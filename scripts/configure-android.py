from pathlib import Path
import xml.etree.ElementTree as ET
import shutil
import subprocess
p=Path("android/app/src/main/AndroidManifest.xml")
ns="http://schemas.android.com/apk/res/android"
ET.register_namespace("android",ns)
a=lambda k:"{"+ns+"}"+k
tree=ET.parse(p)
root=tree.getroot()
for name in ["android.software.leanback","android.hardware.touchscreen"]:
    if not any(x.get(a("name"))==name for x in root.findall("uses-feature")):
        ET.SubElement(root,"uses-feature",{a("name"):name,a("required"):"false"})
app=root.find("application")
app.set(a("banner"),"@drawable/tv_banner")
activity=next(x for x in app.findall("activity") if x.get(a("name"),"").endswith("MainActivity"))
activity.set(a("screenOrientation"),"unspecified")
if not any(x.get(a("name"))=="android.intent.category.LEANBACK_LAUNCHER" for x in activity.findall("intent-filter/category")):
    intent=ET.SubElement(activity,"intent-filter")
    ET.SubElement(intent,"action",{a("name"):"android.intent.action.MAIN"})
    ET.SubElement(intent,"category",{a("name"):"android.intent.category.LEANBACK_LAUNCHER"})
tree.write(p,encoding="utf-8",xml_declaration=True)
dest=Path("android/app/src/main/res/drawable")
dest.mkdir(parents=True,exist_ok=True)
shutil.copy("assets/android/tv_banner.xml",dest/"tv_banner.xml")
