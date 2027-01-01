"""Offline CI check. Run only on a clean build machine with no rack."""
from pathlib import Path
import subprocess
import sys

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
for flags in [[], ['/NOGPU']]:
    test = subprocess.run([contents / 'MacOS/Twelve Edit', '--twelve-offline-check', *flags],
                          timeout=35, text=True, stdout=subprocess.PIPE)
    print(test.stdout)
    test.check_returncode()
    if 'Packaged stock amp rows 33' not in test.stdout:
        raise RuntimeError('Stock amp list failed to render')
