if [ -e $HOME/.local/share/applications/DSPlayer2.desktop ] 
    then 
        rm -rf $HOME/.local/share/applications/DSPlayer2.desktop
        echo "Arquivo do start menu deletado"
else
    echo "Arquivo do start menu não existe"
fi

if [ -e $HOME/.config/autostart/dsplayer2.desktop ]
    then
        rm -rf $HOME/.config/autostart/dsplayer2.desktop
        echo "Arquivo de inicialização deletado"
else
    echo "Arquivo de inicialização não existe"
fi

if [ -e $HOME/Desktop/DSPlayer2.desktop ]
    then
        rm -rf $HOME/Desktop/DSPlayer2.desktop
        echo "Icone do desktop deletado"
else 
    if [ -e $HOME/Área\ de\ Trabalho/DSPlayer2.desktop ]
    then
        rm -rf $HOME/Área\ de\ Trabalho/DSPlayer2.desktop
        echo "Icone do desktop deletado"
    else
        echo "Icone do desktop não existe"
    fi
fi

printf "\n\n\n"
echo "Player desinstalado com sucesso"
