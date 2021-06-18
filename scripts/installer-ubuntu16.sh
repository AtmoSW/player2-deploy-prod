echo "Instalando o player..."

mkdir $HOME/.local/share
mkdir $HOME/.local/share/applications/

python3 linuxInstaller.py
chmod 755 ../DSPlayer2.AppImage
