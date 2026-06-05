#!/usr/bin/env python
"""
Centreon Dashboard Launcher
Starts the proxy and opens the browser automatically.
"""

import subprocess
import sys
import os
import time
import webbrowser
import signal

PROXY_PORT = 5000
PROXY_HOST = "127.0.0.1"

def is_port_in_use(port):
    """Check if port is already in use"""
    import socket
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind((PROXY_HOST, port))
            return False
        except socket.error:
            return True

def start_proxy():
    """Start the centreon_proxy.py as a subprocess"""
    print("Starting Centreon Proxy...")
    
    # Use sys.executable to get the current Python interpreter
    proxy_process = subprocess.Popen(
        [sys.executable, "centreon_proxy.py"],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1
    )
    
    return proxy_process

def wait_for_server(port, timeout=10):
    """Wait for the server to start responding"""
    import urllib.request
    import urllib.error
    
    start_time = time.time()
    while time.time() - start_time < timeout:
        try:
            urllib.request.urlopen(f"http://{PROXY_HOST}:{port}", timeout=1)
            return True
        except (urllib.error.URLError, ConnectionRefusedError):
            time.sleep(0.5)
    return False

def open_browser():
    """Open the dashboard in default browser"""
    url = f"http://{PROXY_HOST}:{PROXY_PORT}"
    print(f"\nOpening dashboard at: {url}")
    webbrowser.open(url)

def signal_handler(sig, frame):
    """Handle Ctrl+C gracefully"""
    print("\n\nShutting down Centreon Proxy...")
    sys.exit(0)

def main():
    signal.signal(signal.SIGINT, signal_handler)
    
    # Check if port is already in use
    if is_port_in_use(PROXY_PORT):
        print(f"Port {PROXY_PORT} is already in use.")
        print(f"Opening browser to http://{PROXY_HOST}:{PROXY_PORT}")
        open_browser()
        print("\nPress Ctrl+C to exit...")
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            print("\nExiting...")
        return
    
    # Start the proxy
    proxy_process = start_proxy()
    
    # Wait for server to start
    print("Waiting for server to start...")
    if wait_for_server(PROXY_PORT):
        open_browser()
    else:
        print(f"ERROR: Server did not start within timeout.")
        print("Check centreon_proxy.py for errors.")
        proxy_process.terminate()
        sys.exit(1)
    
    # Keep the script running and show proxy output
    print("\n=== Proxy is running. Press Ctrl+C to stop ===\n")
    try:
        for line in proxy_process.stdout:
            print(line, end='')
    except KeyboardInterrupt:
        print("\n\nShutting down...")
        proxy_process.terminate()
        proxy_process.wait()
        print("Done.")

if __name__ == "__main__":
    main()