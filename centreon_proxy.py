from flask import Flask, jsonify, request
from flask_cors import CORS
import requests
import time
import json
import os

app = Flask(__name__)
CORS(app, origins='*', allow_headers=['Content-Type', 'centreon-auth-token'], supports_credentials=True)

# ========== CONFIGURATION ==========
CENTREON_URL = "https://ceva-centreon.logistics.corp/centreon/api/index.php"
USERNAME = "demesao" # <========== Change THIS ==========
PASSWORD = "ChittyChittyBangBang!" # <========== Change THIS ==========
# ===================================

TOKEN_CACHE = {"token": None, "expires": 0}

def get_auth_token():
    """Get Centreon auth token"""
    now = time.time()
    if TOKEN_CACHE["token"] and TOKEN_CACHE["expires"] > now:
        return TOKEN_CACHE["token"]
    
    try:
        response = requests.post(
            f"{CENTREON_URL}?action=authenticate",
            data={"username": USERNAME, "password": PASSWORD},
            verify=False,
            timeout=10
        )
        result = response.json()
        TOKEN_CACHE["token"] = result.get("authToken")
        TOKEN_CACHE["expires"] = now + 3500
        print(f"Token obtained at {time.ctime()}")
        return TOKEN_CACHE["token"]
    except Exception as e:
        print(f"Auth error: {e}")
        return None

def get_services_by_status(status, view_type="unhandled"):
    """Fetch services filtered by status - MATCHES CENTREON UI"""
    token = get_auth_token()
    if not token:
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
        "centreon-auth-token": token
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

def format_duration(minutes):
    """Format minutes into human readable string like '6M 3w', '2d 7h', '5h 19m'"""
    if minutes <= 0:
        return "0m"
    
    months = int(minutes / (30 * 24 * 60))
    remaining = minutes % (30 * 24 * 60)
    
    weeks = int(remaining / (7 * 24 * 60))
    remaining = remaining % (7 * 24 * 60)
    
    days = int(remaining / (24 * 60))
    remaining = remaining % (24 * 60)
    
    hours = int(remaining / 60)
    mins = remaining % 60
    
    parts = []
    if months > 0:
        parts.append(f"{months}M")
    if weeks > 0:
        parts.append(f"{weeks}w")
    if days > 0:
        parts.append(f"{days}d")
    if hours > 0:
        parts.append(f"{hours}h")
    if mins > 0:
        parts.append(f"{mins}m")
    
    return ' '.join(parts)

# ========== API ENDPOINTS ==========

@app.route('/')
def health():
    return jsonify({"status": "ok", "message": "Centreon Proxy for Grafana"})

@app.route('/api/all', methods=['GET'])
def get_all_counts():
    """Get counts matching Centreon UI's unhandled + ok views"""
    critical_services = get_services_by_status("critical", "unhandled")
    warning_services = get_services_by_status("warning", "unhandled")
    unknown_services = get_services_by_status("unknown", "unhandled")
    ok_services = get_services_by_status("ok", "all")
    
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
    services = get_services_by_status("critical", "unhandled")
    return jsonify({"critical": len(services)})

@app.route('/api/warning', methods=['GET'])
def get_warning():
    services = get_services_by_status("warning", "unhandled")
    return jsonify({"warning": len(services)})

@app.route('/api/unknown', methods=['GET'])
def get_unknown():
    services = get_services_by_status("unknown", "unhandled")
    return jsonify({"unknown": len(services)})

@app.route('/api/ok', methods=['GET'])
def get_ok():
    services = get_services_by_status("ok", "all")
    return jsonify({"ok": len(services)})

@app.route('/api/critical/list', methods=['GET'])
def get_critical_list():
    services = get_services_by_status("critical", "unhandled")
    result = []
    for s in services[:200]:
        # Calculate duration in critical state
        last_change = s.get('last_state_change', 0)
        if isinstance(last_change, str):
            try:
                last_change = int(last_change)
            except:
                last_change = 0
        
        duration_seconds = 0
        if last_change:
            duration_seconds = int(time.time() - last_change)
        
        # Format duration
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
        
        result.append({
            "host": s.get('name', s.get('host_name', '')),
            "service": s.get('description', ''),
            "output": (s.get('output', '')[:150] + '...') if len(s.get('output', '')) > 150 else s.get('output', ''),
            "duration": duration_str
        })
    return jsonify({
        "critical_services": result,
        "total": len(services)
    })

# ========== DASHBOARD SERVING ==========

@app.route('/dashboard')
def serve_dashboard():
    with open('website/index.html', 'r', encoding='utf-8') as f:
        return f.read()

@app.route('/style.css')
def serve_css():
    with open('website/style.css', 'r', encoding='utf-8') as f:
        return f.read(), 200, {'Content-Type': 'text/css'}

@app.route('/script.js')
def serve_js():
    with open('website/script.js', 'r', encoding='utf-8') as f:
        return f.read(), 200, {'Content-Type': 'application/javascript'}

if __name__ == '__main__':
    print("=" * 50)
    print("  Centreon Monitoring Dashboard")
    print("=" * 50)
    print("Starting Centreon Proxy...")
    print("")
    print("📊 DASHBOARD URL:")
    print("   http://localhost:5000/dashboard")
    print("   http://192.168.18.134:5000/dashboard")
    print("")
    print("🔗 API ENDPOINTS:")
    print("   GET /api/all")
    print("   GET /api/critical")
    print("   GET /api/warning")
    print("   GET /api/unknown")
    print("   GET /api/ok")
    print("   GET /api/critical/list")
    print("=" * 50)
    app.run(host='0.0.0.0', port=5000, debug=False)