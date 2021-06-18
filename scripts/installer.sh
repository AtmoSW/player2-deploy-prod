if [ -e /bin/node ] 
    then 
        echo "NodeJS já está instalado"
else
    echo "Instalando NodeJS"
    sudo apt install nodejs -y
fi

echo "Instalando o player..."

mkdir $HOME/.local/share
mkdir $HOME/.local/share/applications/

node ./linuxInstaller.js
chmod 755 ../DSPlayer2.AppImage