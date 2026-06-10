from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
import requests
import time
import json
import secrets
import os
from datetime import datetime
import json

# ============================================================
# ACKNOWLEDGEMENT STORAGE (JSON file)
# ============================================================
ACK_FILE = os.path.join(os.path.dirname(__file__), 'acknowledgements.json')

def load_acks():
    """Load acknowledgements from JSON file"""
    if not os.path.exists(ACK_FILE):
        return {}
    try:
        with open(ACK_FILE, 'r') as f:
            return json.load(f)
    except:
        return {}

def save_acks(acks):
    """Save acknowledgements to JSON file"""
    with open(ACK_FILE, 'w') as f:
        json.dump(acks, f, indent=2)

# ============================================================

app = Flask(__name__)
CORS(app, origins='*', allow_headers=['Content-Type', 'centreon-auth-token', 'X-Auth-Token'], supports_credentials=True)

WEBSITE_FOLDER = os.path.join(os.path.dirname(__file__), 'website')

# ========== CONFIGURATION ==========
CENTREON_URL = "https://cevamonitoring.logistics.corp/centreon/api/index.php"


# ===========================================

# Store active sessions
active_sessions = {}


# ============================================================
# HELPER FUNCTIONS
# ============================================================

def get_auth_token(username, password):
    """Get Centreon auth token - credentials required, no fallback"""
    if not username or not password:
        print("ERROR: Username and password are required")
        return None
    
    try:
        response = requests.post(
            f"{CENTREON_URL}?action=authenticate",
            data={"username": username, "password": password},
            verify=False,
            timeout=10
        )
        result = response.json()
        token = result.get("authToken")
        if token:
            print(f"Token obtained for user: {username} at {time.ctime()}")
        else:
            print(f"Auth failed for user: {username}")
        return token
    except Exception as e:
        print(f"Auth error for user {username}: {e}")
        return None


def get_services_by_status(status, view_type="unhandled", user_token=None):
    """Fetch services filtered by status"""
    if not user_token:
        print(f"ERROR: get_services_by_status called without user_token for status={status}")
        return []
    
    params = {
        "object": "centreon_realtime_services",
        "action": "list",
        "viewType": view_type,
        "limit": 50000
    }
    if status:
        params["status"] = status
    
    headers = {
        "Content-Type": "application/json",
        "centreon-auth-token": user_token
    }
    
    try:
        response = requests.get(
            CENTREON_URL,
            params=params,
            headers=headers,
            verify=False,
            timeout=30
        )
        data = response.json()
        
        if isinstance(data, list):
            return data
        elif isinstance(data, dict) and 'result' in data:
            return data['result']
        else:
            return []
    except Exception as e:
        print(f"API error: {e}")
        return []


def get_all_host_pollers(user_token):
    """Get all hosts with their poller names (instance_name)"""
    if not user_token:
        print("ERROR: get_all_host_pollers called without user_token")
        return {}
    
    params = {
        "object": "centreon_realtime_hosts",
        "action": "list",
        "limit": 50000
    }
    
    headers = {
        "Content-Type": "application/json",
        "centreon-auth-token": user_token
    }
    
    try:
        response = requests.get(
            CENTREON_URL,
            params=params,
            headers=headers,
            verify=False,
            timeout=30
        )
        hosts = response.json()
        
        poller_map = {}
        for host in hosts:
            poller_map[host['id']] = host.get('instance_name', 'Unknown')
        
        print(f"Loaded {len(poller_map)} host pollers")
        return poller_map
    except Exception as e:
        print(f"Error fetching host pollers: {e}")
        return {}


def get_session_token():
    """Extract and validate session token, return (session, centreon_token)"""
    session_token = request.headers.get('X-Auth-Token')
    
    if not session_token:
        return None, None
    
    session = active_sessions.get(session_token)
    
    if not session or session['expires'] < time.time():
        if session_token in active_sessions:
            del active_sessions[session_token]
        return None, None
    
    # Return both the session and the stored Centreon token
    return session, session.get('centreon_token')


def format_duration(seconds):
    """Format duration in seconds to human readable string"""
    if seconds < 0:
        return "0s"
    elif seconds < 60:
        return f"{seconds}s"
    elif seconds < 3600:
        return f"{seconds // 60}m"
    elif seconds < 86400:
        hours = seconds // 3600
        minutes = (seconds % 3600) // 60
        return f"{hours}h {minutes}m"
    else:
        days = seconds // 86400
        hours = (seconds % 86400) // 3600
        return f"{days}d {hours}h"


def build_service_list(services, host_pollers):
    """Build service list with poller information"""
    result = []
    for s in services:
        host_id = s.get('host_id')
        host_name = s.get('name', s.get('host_name', ''))
        
        # Get poller from map or default to 'Unknown'
        poller = host_pollers.get(host_id, 'Unknown')
        
        # Calculate duration
        last_change = s.get('last_state_change', 0)
        if isinstance(last_change, str):
            try:
                last_change = int(last_change)
            except:
                last_change = 0
        
        duration_seconds = 0
        if last_change:
            duration_seconds = int(time.time() - last_change)
        
        duration_str = format_duration(duration_seconds)
        
        result.append({
            "host": host_name,
            "service": s.get('description', ''),
            "output": (s.get('output', '')[:200] + '...') if len(s.get('output', '')) > 200 else s.get('output', ''),
            "duration": duration_str,
            "poller": poller
        })
    
    return result


# ============================================================
# AUTHENTICATION ENDPOINTS
# ============================================================

@app.route('/auth/login', methods=['POST'])
def auth_login():
    """Authenticate user against Centreon API - no proxy credentials"""
    data = request.get_json()
    username = data.get('username')
    password = data.get('password')
    
    if not username or not password:
        return jsonify({"success": False, "message": "Username and password required"}), 400
    
    # Get Centreon token using user's credentials (no fallback)
    centreon_token = get_auth_token(username, password)
    
    if not centreon_token:
        return jsonify({"success": False, "message": "Invalid username or password"}), 401
    
    # Create session token for this browser session
    session_token = secrets.token_urlsafe(32)
    
    # Store both the session token AND the Centreon token
    active_sessions[session_token] = {
        "username": username,
        "centreon_token": centreon_token,
        "expires": time.time() + 10800  # 3 hours
    }
    
    return jsonify({
        "success": True,
        "token": session_token,
        "user": username,
        "expires": time.time() + 10800
    })


@app.route('/auth/verify', methods=['GET'])
def auth_verify():
    """Verify if session token is valid"""
    session_token = request.headers.get('X-Auth-Token')
    
    if not session_token:
        return jsonify({"valid": False}), 401
    
    session = active_sessions.get(session_token)
    
    if not session:
        return jsonify({"valid": False}), 401
    
    if session['expires'] < time.time():
        del active_sessions[session_token]
        return jsonify({"valid": False}), 401
    
    return jsonify({"valid": True, "user": session['username']})


@app.route('/auth/logout', methods=['POST'])
def auth_logout():
    """Logout user"""
    session_token = request.headers.get('X-Auth-Token')
    
    if session_token and session_token in active_sessions:
        del active_sessions[session_token]
    
    return jsonify({"success": True})


# ============================================================
# WEBSITE ENDPOINTS
# ============================================================

@app.route('/')
def serve_index():
    return send_from_directory(WEBSITE_FOLDER, 'index.html')


@app.route('/index.html')
def serve_index_html():
    return send_from_directory(WEBSITE_FOLDER, 'index.html')


@app.route('/style.css')
def serve_css():
    return send_from_directory(WEBSITE_FOLDER, 'style.css')


@app.route('/pollers.css')
def serve_pollers_css():
    return send_from_directory(WEBSITE_FOLDER, 'pollers.css')


@app.route('/pollers.js')
def serve_pollers_js():
    return send_from_directory(WEBSITE_FOLDER, 'pollers.js')


@app.route('/pollers.html')
def serve_pollers_html():
    return send_from_directory(WEBSITE_FOLDER, 'pollers.html')


@app.route('/login.html')
def serve_login():
    return send_from_directory(WEBSITE_FOLDER, 'login.html')


@app.route('/logout.html')
def serve_logout():
    return send_from_directory(WEBSITE_FOLDER, 'logout.html')


@app.route('/sla.css')
def serve_sla_css():
    return send_from_directory(WEBSITE_FOLDER, 'sla.css')


@app.route('/sla.js')
def serve_sla_js():
    return send_from_directory(WEBSITE_FOLDER, 'sla.js')


@app.route('/sla.html')
def serve_sla_html():
    return send_from_directory(WEBSITE_FOLDER, 'sla.html')


@app.route('/logs.css')
def serve_logs_css():
    return send_from_directory(WEBSITE_FOLDER, 'logs.css')


@app.route('/logs.js')
def serve_logs_js():
    return send_from_directory(WEBSITE_FOLDER, 'logs.js')


@app.route('/logs.html')
def serve_logs_html():
    return send_from_directory(WEBSITE_FOLDER, 'logs.html')


# ============================================================
# API ENDPOINTS
# ============================================================

@app.route('/api/all', methods=['GET'])
def get_all_counts():
    session, centreon_token = get_session_token()
    if not session or not centreon_token:
        return jsonify({"error": "Unauthorized"}), 401
    
    user_token = centreon_token
    
    critical_services = get_services_by_status("critical", "unhandled", user_token)
    warning_services = get_services_by_status("warning", "unhandled", user_token)
    unknown_services = get_services_by_status("unknown", "unhandled", user_token)
    ok_services = get_services_by_status("ok", "all", user_token)
    
    critical = len(critical_services)
    warning = len(warning_services)
    unknown = len(unknown_services)
    ok = len(ok_services)
    
    print(f"Counts - Critical: {critical}, Warning: {warning}, Unknown: {unknown}, OK: {ok}")
    
    return jsonify({
        "critical": critical,
        "warning": warning,
        "unknown": unknown,
        "ok": ok,
        "total": critical + warning + unknown + ok
    })


@app.route('/api/critical/list', methods=['GET'])
def get_critical_list():
    session, centreon_token = get_session_token()
    if not session or not centreon_token:
        return jsonify({"error": "Unauthorized"}), 401
    
    user_token = centreon_token
    
    # Get all host pollers
    host_pollers = get_all_host_pollers(user_token)
    
    # Get critical services
    services = get_services_by_status("critical", "unhandled", user_token)
    
    # Build response with poller information
    result = build_service_list(services, host_pollers)
    
    return jsonify({
        "critical_services": result,
        "total": len(services)
    })


@app.route('/api/warning/list', methods=['GET'])
def get_warning_list():
    session, centreon_token = get_session_token()
    if not session or not centreon_token:
        return jsonify({"error": "Unauthorized"}), 401
    
    user_token = centreon_token
    
    # Get all host pollers
    host_pollers = get_all_host_pollers(user_token)
    
    # Get warning services
    services = get_services_by_status("warning", "unhandled", user_token)
    
    # Build response with poller information
    result = build_service_list(services, host_pollers)
    
    return jsonify({
        "warning_services": result,
        "total": len(services)
    })


@app.route('/api/unknown/list', methods=['GET'])
def get_unknown_list():
    session, centreon_token = get_session_token()
    if not session or not centreon_token:
        return jsonify({"error": "Unauthorized"}), 401
    
    user_token = centreon_token
    
    # Get all host pollers
    host_pollers = get_all_host_pollers(user_token)
    
    # Get unknown services
    services = get_services_by_status("unknown", "unhandled", user_token)
    
    # Build response with poller information
    result = build_service_list(services, host_pollers)
    
    return jsonify({
        "unknown_services": result,
        "total": len(services)
    })


@app.route('/api/poller/summary', methods=['GET'])
def get_poller_summary():
    session, centreon_token = get_session_token()
    if not session or not centreon_token:
        return jsonify({"error": "Unauthorized"}), 401
    
    user_token = centreon_token
    
    # Get all host pollers
    host_pollers = get_all_host_pollers(user_token)
    
    # Get all services with issues
    critical_services = get_services_by_status("critical", "unhandled", user_token)
    warning_services = get_services_by_status("warning", "unhandled", user_token)
    unknown_services = get_services_by_status("unknown", "unhandled", user_token)
    
    # Count services per poller
    poller_counts = {}
    
    for service in critical_services:
        poller = host_pollers.get(service.get('host_id'), 'Unknown')
        if poller not in poller_counts:
            poller_counts[poller] = {"critical": 0, "warning": 0, "unknown": 0}
        poller_counts[poller]["critical"] += 1
    
    for service in warning_services:
        poller = host_pollers.get(service.get('host_id'), 'Unknown')
        if poller not in poller_counts:
            poller_counts[poller] = {"critical": 0, "warning": 0, "unknown": 0}
        poller_counts[poller]["warning"] += 1
    
    for service in unknown_services:
        poller = host_pollers.get(service.get('host_id'), 'Unknown')
        if poller not in poller_counts:
            poller_counts[poller] = {"critical": 0, "warning": 0, "unknown": 0}
        poller_counts[poller]["unknown"] += 1
    
    # Convert to list format
    poller_list = []
    for name, counts in poller_counts.items():
        poller_list.append({
            "name": name,
            "critical": counts["critical"],
            "warning": counts["warning"],
            "unknown": counts["unknown"]
        })
    
    poller_list.sort(key=lambda x: x["name"])
    
    return jsonify({
        "pollers": poller_list,
        "total": len(poller_list)
    })


@app.route('/api/pollers/data', methods=['GET'])
def get_pollers_data():
    session, centreon_token = get_session_token()
    if not session or not centreon_token:
        return jsonify({"error": "Unauthorized"}), 401
    
    user_token = centreon_token
    
    # Get all services with their poller info
    critical_services = get_services_by_status("critical", "unhandled", user_token)
    warning_services = get_services_by_status("warning", "unhandled", user_token)
    unknown_services = get_services_by_status("unknown", "unhandled", user_token)
    
    # Get host pollers mapping
    host_pollers = get_all_host_pollers(user_token)
    
    # Count services per poller
    poller_stats = {}
    
    # Count critical
    for service in critical_services:
        host_id = service.get('host_id')
        poller = host_pollers.get(host_id, 'Unknown')
        if poller not in poller_stats:
            poller_stats[poller] = {"critical": 0, "warning": 0, "unknown": 0, "total": 0}
        poller_stats[poller]["critical"] += 1
        poller_stats[poller]["total"] += 1
    
    # Count warning
    for service in warning_services:
        host_id = service.get('host_id')
        poller = host_pollers.get(host_id, 'Unknown')
        if poller not in poller_stats:
            poller_stats[poller] = {"critical": 0, "warning": 0, "unknown": 0, "total": 0}
        poller_stats[poller]["warning"] += 1
        poller_stats[poller]["total"] += 1
    
    # Count unknown
    for service in unknown_services:
        host_id = service.get('host_id')
        poller = host_pollers.get(host_id, 'Unknown')
        if poller not in poller_stats:
            poller_stats[poller] = {"critical": 0, "warning": 0, "unknown": 0, "total": 0}
        poller_stats[poller]["unknown"] += 1
        poller_stats[poller]["total"] += 1
    
    # Convert to list
    result = []
    for poller, stats in poller_stats.items():
        result.append({
            "Poller": poller,
            "Warning": stats["warning"],
            "Critical": stats["critical"],
            "Unknown": stats["unknown"],
            "Total": stats["total"]
        })
    
    # Sort by poller name
    result.sort(key=lambda x: x["Poller"])
    
    return jsonify({"pollers": result, "total": len(result)})


# ============================================================
# SLA DATA ENDPOINTS (File-based storage)
# ============================================================

SLA_FILE = os.path.join(os.path.dirname(__file__), 'sla_data.json')


def load_sla_data():
    """Load SLA submissions from JSON file"""
    if not os.path.exists(SLA_FILE):
        return {"submissions": [], "next_id": 1}
    try:
        with open(SLA_FILE, 'r') as f:
            return json.load(f)
    except:
        return {"submissions": [], "next_id": 1}


def save_sla_data(data):
    """Save SLA submissions to JSON file"""
    with open(SLA_FILE, 'w') as f:
        json.dump(data, f, indent=2, default=str)


@app.route('/api/sla/data', methods=['POST'])
def post_sla_data():
    """Receive SLA data from Postman and append to storage"""
    session, centreon_token = get_session_token()
    if not session or not centreon_token:
        return jsonify({"error": "Unauthorized"}), 401
    
    try:
        incoming = request.get_json()
        
        # Handle different possible formats
        if isinstance(incoming, list):
            records = incoming
        elif isinstance(incoming, dict) and 'data' in incoming:
            records = incoming['data']
        elif isinstance(incoming, dict) and 'records' in incoming:
            records = incoming['records']
        else:
            records = [incoming] if incoming else []
        
        if not records:
            return jsonify({"error": "No data provided"}), 400
        
        # Load existing data
        sla_data = load_sla_data()
        
        # Add new submission
        submission = {
            "id": sla_data["next_id"],
            "submitted_at": datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
            "data": records,
            "record_count": len(records)
        }
        
        sla_data["submissions"].append(submission)
        sla_data["next_id"] += 1
        
        save_sla_data(sla_data)
        
        return jsonify({
            "success": True,
            "submission_id": submission["id"],
            "submitted_at": submission["submitted_at"],
            "record_count": len(records)
        }), 201
        
    except Exception as e:
        print(f"Error saving SLA data: {e}")
        return jsonify({"error": str(e)}), 500


@app.route('/api/sla/data', methods=['GET'])
def get_sla_data():
    """Retrieve all SLA submissions"""
    session, centreon_token = get_session_token()
    if not session or not centreon_token:
        return jsonify({"error": "Unauthorized"}), 401
    
    sla_data = load_sla_data()
    
    # Get query parameters for filtering
    submission_id = request.args.get('id')
    from_date = request.args.get('from_date')
    to_date = request.args.get('to_date')
    limit = request.args.get('limit', 100, type=int)
    
    submissions = sla_data.get("submissions", [])
    
    # Apply filters
    if submission_id:
        submissions = [s for s in submissions if s["id"] == int(submission_id)]
    
    if from_date:
        submissions = [s for s in submissions if s["submitted_at"] >= from_date]
    
    if to_date:
        submissions = [s for s in submissions if s["submitted_at"] <= to_date]
    
    # Sort by most recent first
    submissions = sorted(submissions, key=lambda x: x["submitted_at"], reverse=True)
    
    # Apply limit
    submissions = submissions[:limit]
    
    return jsonify({
        "submissions": submissions,
        "total": len(submissions),
        "total_submissions": len(sla_data.get("submissions", []))
    })


@app.route('/api/pollers/list', methods=['GET'])
def get_pollers_list():
    """Return list of ALL unique poller names from Centreon (not just those with issues)"""
    session, centreon_token = get_session_token()
    if not session or not centreon_token:
        return jsonify({"error": "Unauthorized"}), 401
    
    user_token = centreon_token
    
    # Get all host pollers (this already gets ALL pollers from Centreon)
    host_pollers = get_all_host_pollers(user_token)
    
    # Get unique poller names from ALL hosts
    unique_pollers = sorted(set(host_pollers.values()))
    
    print(f"Returning {len(unique_pollers)} total pollers from Centreon")
    
    return jsonify({
        "pollers": unique_pollers,
        "total": len(unique_pollers)
    })

# ============================================================
# ACKNOWLEDGEMENT API ENDPOINTS
# ============================================================

ACK_FILE = os.path.join(os.path.dirname(__file__), 'acknowledgements.json')

def load_acks():
    """Load acknowledgements from JSON file"""
    if not os.path.exists(ACK_FILE):
        return {}
    try:
        with open(ACK_FILE, 'r') as f:
            return json.load(f)
    except:
        return {}

def save_acks(acks):
    """Save acknowledgements to JSON file"""
    with open(ACK_FILE, 'w') as f:
        json.dump(acks, f, indent=2)

@app.route('/api/acknowledge', methods=['POST'])
def acknowledge_service():
    """Store acknowledgement for a service"""
    session, centreon_token = get_session_token()
    if not session or not centreon_token:
        return jsonify({"error": "Unauthorized"}), 401
    
    data = request.get_json()
    service_key = data.get('service_key')
    
    if not service_key:
        return jsonify({"error": "service_key required"}), 400
    
    acks = load_acks()
    
    acks[service_key] = {
        "acknowledged_by": session['username'],
        "acknowledged_at": datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
        "host": data.get('host'),
        "service": data.get('service'),
        "status": data.get('status')
    }
    
    save_acks(acks)
    
    return jsonify({
        "success": True,
        "message": "Service acknowledged",
        "acknowledged_by": session['username'],
        "acknowledged_at": acks[service_key]['acknowledged_at']
    })

@app.route('/api/acknowledgement_status', methods=['GET'])
def get_acknowledgement_status():
    """Get acknowledgement status for a service"""
    session, centreon_token = get_session_token()
    if not session or not centreon_token:
        return jsonify({"error": "Unauthorized"}), 401
    
    service_key = request.args.get('service_key')
    
    if not service_key:
        return jsonify({"error": "service_key required"}), 400
    
    acks = load_acks()
    
    if service_key in acks:
        return jsonify({
            "acknowledged": True,
            "acknowledged_by": acks[service_key]['acknowledged_by'],
            "acknowledged_at": acks[service_key]['acknowledged_at']
        })
    else:
        return jsonify({"acknowledged": False})


# ============================================================
# ADD THIS NEW ENDPOINT RIGHT HERE (after the above, before if __name__)
# ============================================================

@app.route('/api/log/event', methods=['POST'])
def log_event():
    """Log event (critical, acknowledged, recovered) to database"""
    session, centreon_token = get_session_token()
    if not session or not centreon_token:
        return jsonify({"error": "Unauthorized"}), 401
    
    try:
        data = request.get_json()
        print(f"Received data: {data}")  # DEBUG: Print what is received
        
        if not data:
            return jsonify({"error": "No data provided"}), 400
        
        event_type = data.get('event_type', 'unknown')
        host = data.get('host', 'unknown')
        service = data.get('service', 'unknown')
        
        print(f"📝 EVENT LOG: {event_type.upper()} - {host} | {service}")
        
        return jsonify({"success": True, "message": "Event logged"})
        
    except Exception as e:
        import traceback
        traceback.print_exc()  # This will print the full error in terminal
        print(f"Error: {e}")
        return jsonify({"error": str(e)}), 500

# ============================================================


if __name__ == '__main__':
    print("Starting Centreon Proxy...")
    print("Listening on http://0.0.0.0:5000")
    print("\n=== ENDPOINTS ===")
    print("POST http://localhost:5000/auth/login - Login")
    print("GET http://localhost:5000/api/all - Get counts")
    print("GET http://localhost:5000/api/critical/list - Get critical services")
    print("GET http://localhost:5000/api/warning/list - Get warning services")
    print("GET http://localhost:5000/api/unknown/list - Get unknown services")
    print("GET http://localhost:5000/api/poller/summary - Get poller summary")
    print("GET http://localhost:5000/api/pollers/data - Get pollers data")
    print("GET/POST http://localhost:5000/api/sla/data - SLA data")
    print("================\n")
    app.run(host='0.0.0.0', port=5000, debug=False)
    