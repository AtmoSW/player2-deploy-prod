import os
import shutil


def createLinuxInstaller():
    current_path = os.path.dirname(os.path.abspath(__file__))
    dist_installer = f"{current_path}/../dist/installer"

    if os.path.isfile(dist_installer) == False:
        os.mkdir(dist_installer)

    shutil.copyfile(f'{current_path}/linuxInstaller.py',
                    f'{dist_installer}/linuxInstaller.py')

    shutil.copyfile(
        f'{current_path}/../src/img/logo_atmo_256_transparente.png',
        f'{dist_installer}/logo_atmo_256_transparente.png',
    )

    os.chmod(f'{current_path}/installer-ubuntu16.sh', 400)
    os.chmod(f'{current_path}/uninstall.sh', 400)
    shutil.copyfile(f'{current_path}/installer-ubuntu16.sh',
                    f'{dist_installer}/installer.sh')
    shutil.copyfile(f'{current_path}/uninstall.sh',
                    f'{dist_installer}/uninstall.sh')
    print('Instalador criado com sucesso!')

    print('Para instalar o player basta executar o arquivo installer.sh')


createLinuxInstaller()
