import os
import shutil


def create_linux_shortcut(path):
    exec_path = "Exec={}/../DSPlayer2.AppImage".format(os.path.dirname(os.path.abspath(__file__)))
    icon_path = "Icon={}/logo_atmo_256_transparente.png".format(os.path.dirname(os.path.abspath(__file__)))

    shortcut_data = """[Desktop Entry]
Name=DSPlayer2
Comment=DSPlayer2
{}
{}
Terminal=false
Type=Application
StartupNotify=true""".format(exec_path, icon_path)

    with open(path, "x") as file:
        file.write(shortcut_data)


def linux_installer():
    home = os.environ['HOME']
    linux_path = os.path.join(home, '.local', 'share',
                              'applications', 'DSPlayer2.desktop')
    autostart_path = os.path.join(
        home, '.config', 'autostart', 'dsplayer2.desktop')

    if os.path.isfile(linux_path) == False:
        create_linux_shortcut(linux_path)

    desktop_dir = ''
    if os.path.isdir('{}/Desktop'.format(home)):
        desktop_dir = 'Desktop'
    else:
        desktop_dir = 'Área de Trabalho'

    desktop_path = os.path.join(home, desktop_dir, 'DSPlayer2.desktop')

    if os.path.isfile(desktop_path) == False:
        os.symlink(linux_path, desktop_path)


    if os.path.isfile(autostart_path) == False:
        create_linux_shortcut(autostart_path)

    print('instalação finalizada')


linux_installer()
