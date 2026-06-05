# Deployment Steps for Centreon Dashboard

## Prerequisites
- Python 3.8+
- pip
- Access to Centreon API URL
- Centreon credentials

## Installation
1. Copy project folder to target machine
2. Install dependencies: pip install flask flask-cors requests python-dotenv
3. Create .env file with: (list required variables)
4. Run: python launch.py

## Configuration
- Proxy runs on port 5000
- Access via http://server-ip:5000
- First login uses Centreon credentials

## Troubleshooting
- If port 5000 is busy, change PORT variable in launch.py
- Check proxy logs in terminal