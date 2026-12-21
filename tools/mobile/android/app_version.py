"""Read the mobile display version from the APK manifest for both builds."""
from pathlib import Path
import re
from xml.etree import ElementTree

manifest = ElementTree.parse(Path(__file__).with_name('AndroidManifest.xml')).getroot()
APP_VERSION = manifest.attrib['{http://schemas.android.com/apk/res/android}versionName']
if not re.fullmatch(r'[A-Za-z0-9.+_-]+', APP_VERSION):
    raise ValueError('Invalid Android versionName')
