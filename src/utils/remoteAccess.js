const { ipcRenderer } = require('electron');

let peerConnection;
let localStream;

const configuration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
  ],
};

const initializeRemoteAccess = async (socket, hash) => {
  try {
    const sources = await ipcRenderer.invoke('get-desktop-sources');
    
    const targetSource = sources[0];
    
    if (!targetSource) {
      console.error('Nenhuma tela encontrada para capturar.');
      return;
    }

    const constraints = {
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: targetSource.id,
          minWidth: 1280,
          maxWidth: 1920,
          minHeight: 720,
          maxHeight: 1080
        }
      }
    };

    localStream = await navigator.mediaDevices.getUserMedia(constraints);

    peerConnection = new RTCPeerConnection(configuration);

    localStream.getTracks().forEach(track => {
      peerConnection.addTrack(track, localStream);
    });

    peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('webrtc-ice-candidate-from-player', {
          hash,
          candidate: event.candidate
        });
      }
    };

    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);

    socket.emit('webrtc-offer', {
      hash,
      offer
    });

    console.log('WebRTC: Oferta criada e enviada pelo Socket.io');

  } catch (err) {
    console.error('Erro ao inicializar acesso remoto WebRTC:', err);
  }
};

const handleRemoteAnswer = async (answer) => {
  if (peerConnection) {
    const remoteDesc = new RTCSessionDescription(answer);
    await peerConnection.setRemoteDescription(remoteDesc);
    console.log('WebRTC: Resposta remota definida');
  }
};

const handleIceCandidate = async (candidate) => {
  if (peerConnection) {
    try {
      await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
      console.log('WebRTC: ICE Candidate adicionado com sucesso');
    } catch (e) {
      console.error('Erro ao adicionar ICE Candidate:', e);
    }
  }
};

const stopRemoteAccess = () => {
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localStream = null;
  }
};

module.exports = {
  initializeRemoteAccess,
  handleRemoteAnswer,
  handleIceCandidate,
  stopRemoteAccess
};
