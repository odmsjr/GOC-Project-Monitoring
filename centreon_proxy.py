from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
import requests
import time
import json
import secrets
import os

app = Flask(__name__)
CORS(app, origins='*', allow_headers=['Content-Type', 'centreon-auth-token', 'X-Auth-Token'], supports_credentials=True)

# ========== CONFIGURATION ==========
CENTREON_URL = "https://cevamonitoring.logistics.corp/centreon/api/index.php"
# ===================================

# Store active sessions
active_sessions = {}

TOKEN_CACHE = {"token": None, "expires": 0}

def get_auth_token(username=None, password=None):
    """Get Centreon auth token"""
    now = time.time()
    if TOKEN_CACHE["token"] and TOKEN_CACHE["expires"] > now:
        return TOKEN_CACHE["token"]
    
    if username and password:
        use_username = username
        use_password = password
    else:
        use_username = "demesao"
        use_password = "ChittyChittyBangBang!"
    
    try:
        response = requests.post(
            f"{CENTREON_URL}?action=authenticate",
            data={"username": use_username, "password": use_password},
            verify=False,
            timeout=10
        )
        result = response.json()
        token = result.get("authToken")
        if token:
            TOKEN_CACHE["token"] = token
            TOKEN_CACHE["expires"] = now + 3500
            print(f"Token obtained at {time.ctime()}")
        return token
    except Exception as e:
        print(f"Auth error: {e}")
        return None

def get_services_by_status(status, view_type="unhandled", user_token=None):
    """Fetch services filtered by status"""
    if not user_token:
        user_token = get_auth_token()
    
    if not user_token:
        return []
    
    params = {
        "object": "centreon_realtime_services",
        "action": "list",
        "viewType": view_type,
        "limit": 999999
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

def get_session_token():
    """Extract and validate session token from request"""
    session_token = request.headers.get('X-Auth-Token')
    
    if not session_token:
        return None
    
    session = active_sessions.get(session_token)
    
    if not session or session['expires'] < time.time():
        if session_token in active_sessions:
            del active_sessions[session_token]
        return None
    
    return session

# ========== AUTHENTICATION ENDPOINTS ==========

@app.route('/auth/login', methods=['POST'])
def auth_login():
    """Authenticate user against Centreon API"""
    data = request.get_json()
    username = data.get('username')
    password = data.get('password')
    
    if not username or not password:
        return jsonify({"success": False, "message": "Username and password required"}), 400
    
    try:
        auth_response = requests.post(
            f"{CENTREON_URL}?action=authenticate",
            data={"username": username, "password": password},
            verify=False,
            timeout=10
        )
        
        auth_result = auth_response.json()
        token = auth_result.get('authToken')
        
        if not token:
            return jsonify({"success": False, "message": "Invalid username or password"}), 401
        
        session_token = secrets.token_urlsafe(32)
        
        active_sessions[session_token] = {
            "username": username,
            "token": token,
            "expires": time.time() + 3600
        }
        
        return jsonify({
            "success": True,
            "token": session_token,
            "user": username,
            "expires": time.time() + 3600
        })
        
    except Exception as e:
        print(f"Login error: {e}")
        return jsonify({"success": False, "message": "Authentication server error"}), 500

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

# ========== WEBSITE ENDPOINTS ==========

@app.route('/website/<path:filename>')
def serve_website(filename):
    """Serve website files"""
    return send_from_directory('website', filename)

@app.route('/login')
def login_page():
    return send_from_directory('website', 'login.html')

@app.route('/dashboard')
def dashboard_page():
    return send_from_directory('website', 'index.html')

@app.route('/logout')
def logout_page():
    return send_from_directory('website', 'logout.html')

@app.route('/style.css')
def serve_css():
    return send_from_directory('website', 'style.css')

@app.route('/script.js')
def serve_js():
    return send_from_directory('website', 'script.js')

# ========== API ENDPOINTS ==========

@app.route('/')
def health():
    return jsonify({"status": "ok", "message": "Centreon Proxy"})

@app.route('/api/all', methods=['GET'])
def get_all_counts():
    session = get_session_token()
    if not session:
        return jsonify({"error": "Unauthorized"}), 401
    
    user_token = session['token']
    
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

@app.route('/api/critical', methods=['GET'])
def get_critical():
    session = get_session_token()
    if not session:
        return jsonify({"error": "Unauthorized"}), 401
    
    services = get_services_by_status("critical", "unhandled", session['token'])
    return jsonify({"critical": len(services)})

@app.route('/api/warning', methods=['GET'])
def get_warning():
    session = get_session_token()
    if not session:
        return jsonify({"error": "Unauthorized"}), 401
    
    services = get_services_by_status("warning", "unhandled", session['token'])
    return jsonify({"warning": len(services)})

@app.route('/api/unknown', methods=['GET'])
def get_unknown():
    session = get_session_token()
    if not session:
        return jsonify({"error": "Unauthorized"}), 401
    
    services = get_services_by_status("unknown", "unhandled", session['token'])
    return jsonify({"unknown": len(services)})

@app.route('/api/ok', methods=['GET'])
def get_ok():
    session = get_session_token()
    if not session:
        return jsonify({"error": "Unauthorized"}), 401
    
    services = get_services_by_status("ok", "all", session['token'])
    return jsonify({"ok": len(services)})

@app.route('/api/critical/list', methods=['GET'])
def get_critical_list():
    session = get_session_token()
    if not session:
        return jsonify({"error": "Unauthorized"}), 401
    
    services = get_services_by_status("critical", "unhandled", session['token'])
    result = []
    for s in services:
        last_change = s.get('last_state_change', 0)
        if isinstance(last_change, str):
            try:
                last_change = int(last_change)
            except:
                last_change = 0
        
        duration_seconds = 0
        if last_change:
            duration_seconds = int(time.time() - last_change)
        
        if duration_seconds < 60:
            duration_str = f"{duration_seconds}s"
        elif duration_seconds < 3600:
            duration_str = f"{duration_seconds // 60}m"
        elif duration_seconds < 86400:
            hours = duration_seconds // 3600
            minutes = (duration_seconds % 3600) // 60
            duration_str = f"{hours}h {minutes}m"
        else:
            days = duration_seconds // 86400
            hours = (duration_seconds % 86400) // 3600
            duration_str = f"{days}d {hours}h"
        
        # Get poller name from the service data if available
        poller = s.get('poller_name', s.get('instance_name', 'Unknown'))
        
        result.append({
            "host": s.get('name', s.get('host_name', '')),
            "service": s.get('description', ''),
            "output": (s.get('output', '')[:200] + '...') if len(s.get('output', '')) > 200 else s.get('output', ''),
            "duration": duration_str,
            "poller": poller  # ADD THIS LINE
        })
    return jsonify({
        "critical_services": result,
        "total": len(services)
    })

@app.route('/api/warning/list', methods=['GET'])
def get_warning_list():
    session = get_session_token()
    if not session:
        return jsonify({"error": "Unauthorized"}), 401
    
    services = get_services_by_status("warning", "unhandled", session['token'])
    result = []
    for s in services[:500000]:
        last_change = s.get('last_state_change', 0)
        if isinstance(last_change, str):
            try:
                last_change = int(last_change)
            except:
                last_change = 0
        
        duration_seconds = 0
        if last_change:
            duration_seconds = int(time.time() - last_change)
        
        if duration_seconds < 60:
            duration_str = f"{duration_seconds}s"
        elif duration_seconds < 3600:
            duration_str = f"{duration_seconds // 60}m {duration_seconds % 60}s"
        elif duration_seconds < 86400:
            hours = duration_seconds // 3600
            minutes = (duration_seconds % 3600) // 60
            duration_str = f"{hours}h {minutes}m"
        else:
            days = duration_seconds // 86400
            hours = (duration_seconds % 86400) // 3600
            duration_str = f"{days}d {hours}h"
        
        result.append({
            "host": s.get('name', s.get('host_name', '')),
            "service": s.get('description', ''),
            "output": (s.get('output', '')[:200] + '...') if len(s.get('output', '')) > 200 else s.get('output', ''),
            "duration": duration_str
        })
    return jsonify({
        "warning_services": result,
        "total": len(services)
    })

@app.route('/api/unknown/list', methods=['GET'])
def get_unknown_list():
    session = get_session_token()
    if not session:
        return jsonify({"error": "Unauthorized"}), 401
    
    services = get_services_by_status("unknown", "unhandled", session['token'])
    result = []
    for s in services[:500000]:
        last_change = s.get('last_state_change', 0)
        if isinstance(last_change, str):
            try:
                last_change = int(last_change)
            except:
                last_change = 0
        
        duration_seconds = 0
        if last_change:
            duration_seconds = int(time.time() - last_change)
        
        if duration_seconds < 60:
            duration_str = f"{duration_seconds}s"
        elif duration_seconds < 3600:
            duration_str = f"{duration_seconds // 60}m {duration_seconds % 60}s"
        elif duration_seconds < 86400:
            hours = duration_seconds // 3600
            minutes = (duration_seconds % 3600) // 60
            duration_str = f"{hours}h {minutes}m"
        else:
            days = duration_seconds // 86400
            hours = (duration_seconds % 86400) // 3600
            duration_str = f"{days}d {hours}h"
        
        result.append({
            "host": s.get('name', s.get('host_name', '')),
            "service": s.get('description', ''),
            "output": (s.get('output', '')[:200] + '...') if len(s.get('output', '')) > 200 else s.get('output', ''),
            "duration": duration_str
        })
    return jsonify({
        "unknown_services": result,
        "total": len(services)
    })

# ========== GRAFANA SIMPLE JSON ENDPOINTS ==========

@app.route('/search', methods=['POST', 'GET'])
def search():
    return jsonify([
        "critical_count", 
        "warning_count", 
        "unknown_count", 
        "ok_count",
        "critical_services"
    ])

@app.route('/query', methods=['POST'])
def query():
    session = get_session_token()
    if not session:
        return jsonify({"error": "Unauthorized"}), 401
    
    user_token = session['token']
    data = request.get_json()
    targets = data.get('targets', [])
    results = []
    
    for target in targets:
        target_name = target.get('target', '')
        
        if target_name == 'critical_count':
            services = get_services_by_status("critical", "unhandled", user_token)
            results.append({
                "target": "critical_count",
                "datapoints": [[len(services), time.time() * 1000]]
            })
        
        elif target_name == 'warning_count':
            services = get_services_by_status("warning", "unhandled", user_token)
            results.append({
                "target": "warning_count",
                "datapoints": [[len(services), time.time() * 1000]]
            })
        
        elif target_name == 'unknown_count':
            services = get_services_by_status("unknown", "unhandled", user_token)
            results.append({
                "target": "unknown_count",
                "datapoints": [[len(services), time.time() * 1000]]
            })
        
        elif target_name == 'ok_count':
            services = get_services_by_status("ok", "all", user_token)
            results.append({
                "target": "ok_count",
                "datapoints": [[len(services), time.time() * 1000]]
            })
        
        elif target_name == 'critical_services':
            services = get_services_by_status("critical", "unhandled", user_token)
            table_data = []
            for s in services[:100]:
                last_change = s.get('last_state_change', 0)
                if isinstance(last_change, str):
                    try:
                        last_change = int(last_change)
                    except:
                        last_change = 0
                
                duration_minutes = 0
                if last_change:
                    duration_minutes = int((time.time() - last_change) / 60)
                
                if duration_minutes < 60:
                    duration_str = f"{duration_minutes}m"
                elif duration_minutes < 1440:
                    hours = duration_minutes // 60
                    mins = duration_minutes % 60
                    duration_str = f"{hours}h {mins}m"
                else:
                    days = duration_minutes // 1440
                    duration_str = f"{days}d"
                
                last_check_val = s.get('last_check', 0)
                if isinstance(last_check_val, str):
                    try:
                        last_check_val = int(last_check_val)
                    except:
                        last_check_val = 0
                
                table_data.append({
                    "host_name": s.get('name', s.get('host_name', '')),
                    "service": s.get('description', ''),
                    "output": (s.get('output', '')[:150] + '...') if len(s.get('output', '')) > 150 else s.get('output', ''),
                    "duration": duration_str,
                    "last_check": time.strftime('%H:%M:%S', time.localtime(last_check_val)) if last_check_val else 'Unknown',
                    "attempts": f"{s.get('check_attempt', 0)}/{s.get('max_check_attempts', 0)}"
                })
            
            results.append({
                "target": "critical_services",
                "datapoints": [[table_data, time.time() * 1000]],
                "type": "table"
            })
    
    return jsonify(results)

@app.route('/annotations', methods=['POST'])
def annotations():
    return jsonify([])

if __name__ == '__main__':
    print("Starting Centreon Proxy for Grafana...")
    print("Listening on http://0.0.0.0:5000")
    print("\n=== ENDPOINTS ===")
    print("POST http://localhost:5000/auth/login - Login")
    print("GET http://localhost:5000/api/all - Get counts")
    print("GET http://localhost:5000/api/critical/list - Get critical services")
    print("GET http://localhost:5000/api/warning/list - Get warning services")
    print("GET http://localhost:5000/api/unknown/list - Get unknown services")
    print("================\n")
    app.run(host='0.0.0.0', port=5000, debug=False)