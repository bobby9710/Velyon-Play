import re
import subprocess
import sys
import time
from xml.etree import ElementTree as ET

PACKAGE = "com.velyon.play"
ACTIVITY = PACKAGE + "/.MainActivity"
UI_DUMP = "/sdcard/velyon-startup.xml"


def adb(*args):
    return subprocess.check_output(["adb", *args], text=True, timeout=60)


def find_label(*labels):
    deadline = time.monotonic() + 45
    visible = []
    while time.monotonic() < deadline:
        try:
            adb("shell", "rm", "-f", UI_DUMP)
            adb("shell", "uiautomator", "dump", UI_DUMP)
            root = ET.fromstring(adb("shell", "cat", UI_DUMP))
            visible = []
            for node in root.iter("node"):
                names = (node.get("text", ""), node.get("content-desc", ""))
                if any(label in names for label in labels):
                    return node
                visible.extend(name for name in names if name and name not in visible)
        except (ET.ParseError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
            pass
        time.sleep(1)
    raise RuntimeError(f"A tela do aplicativo não exibiu {labels!r}. Itens visíveis: {visible[:25]!r}")


def tap(node):
    bounds = re.findall(r"\d+", node.get("bounds", ""))
    x1, y1, x2, y2 = map(int, bounds)
    adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))


def main(apk):
    print(adb("install", "-r", apk).strip(), flush=True)
    launcher = adb("shell", "cmd", "package", "resolve-activity", "--brief",
                   "-a", "android.intent.action.MAIN", "-c",
                   "android.intent.category.LEANBACK_LAUNCHER", "-p", PACKAGE)
    if ACTIVITY not in launcher:
        raise RuntimeError("O pacote não expõe a atividade para o launcher de TV")
    adb("shell", "wm", "dismiss-keyguard")
    launch = adb("shell", "am", "start", "-W", "-n", ACTIVITY)
    if "Status: ok" not in launch:
        raise RuntimeError(launch)
    find_label("E-mail")
    find_label("Senha")
    find_label("Entrar")
    # A guest-only APK must never pass this smoke test.
    tap(find_label("Criar conta"))
    find_label("Voltar para entrar")
    tap(find_label("Voltar para entrar"))
    find_label("E-mail")
    print("APK instalado, launcher TV confirmado, login e cadastro acessíveis pela API de produção.", flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
