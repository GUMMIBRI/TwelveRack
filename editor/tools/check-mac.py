"""Offline CI check. Run only on a clean build machine with no rack."""
from pathlib import Path
import subprocess
import sys
import time

contents = Path(sys.argv[1]) / 'Contents'
app = contents / 'Resources/app'
java = app / 'assets-local/runtime/bin/java'
bridge = subprocess.run([java, '-jar', app / 'TwelveRackBridge.jar'],
                        input='SHUTDOWN\n', text=True, timeout=15,
                        stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
print(bridge.stdout)
bridge.check_returncode()
for message in ['Listening on', 'Graceful shutdown requested']:
    if message not in bridge.stdout:
        raise RuntimeError('Missing bridge message ' + message)
editor = subprocess.Popen([contents / 'MacOS/Twelve Edit'])
try:
    time.sleep(5)
    if editor.poll() is not None:
        raise RuntimeError('Editor exited during launch')
    print('Packaged app stayed open for 5 seconds')
finally:
    if editor.poll() is None:
        editor.terminate()
        editor.wait(timeout=10)
