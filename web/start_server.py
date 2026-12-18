#!/usr/bin/env python3
"""Simple local server to test telemetry-dashboard.html with animations"""

import socketserver
import threading
import webbrowser
import time
import sys
from http.server import SimpleHTTPRequestHandler

PORT = 8000

def run_server():
    # Use current working directory (portfolio_real/web)
    Handler = SimpleHTTPRequestHandler

    with socketserver.TCPServer(('', PORT), Handler) as server:
        print(f'Server running at http://localhost:{PORT}')
        print('Opening browser in 2 seconds...')
        time.sleep(2)
        try:
            webbrowser.open(f'http://localhost:{PORT}/telemetry-dashboard.html')
        except Exception as e:
            print(f'Could not open browser: {e}')
        print('Press Ctrl+C to stop')
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print('\nServer stopped')
            sys.exit(0)

if __name__ == '__main__':
    run_server()
