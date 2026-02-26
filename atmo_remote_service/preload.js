const { ipcRenderer } = require('electron');

let peerConnection;
let localStream;
let pendingAnswer = null;

const configuration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
  ],
};

ipcRenderer.on('start-webrtc', async (event, hash) => {
  try {
    const sources = await ipcRenderer.invoke('get-desktop-sources');
    const targetSource = sources[0];

    if (!targetSource) {
      console.error('[WebRTC] Nenhuma tela encontrada.');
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

    peerConnection.onicecandidate = (e) => {
      if (e.candidate) {
        ipcRenderer.send('send-webrtc-ice-candidate', { hash, candidate: e.candidate });
      }
    };

    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);

    ipcRenderer.send('send-webrtc-offer', { hash, offer });
    console.log('[WebRTC] Oferta criada e enviada.');

    // Processar answer se chegou antecipadamente
    if (pendingAnswer) {
      console.log('[WebRTC] Processando answer que estava na fila...');
      const remoteDesc = new RTCSessionDescription(pendingAnswer);
      await peerConnection.setRemoteDescription(remoteDesc);
      pendingAnswer = null;
    }

  } catch (err) {
    console.error('[WebRTC] Erro ao inicializar captura de tela:', err);
  }
});

ipcRenderer.on('webrtc-answer', async (event, answer) => {
  if (peerConnection) {
    if (peerConnection.signalingState === 'have-local-offer') {
      try {
        const remoteDesc = new RTCSessionDescription(answer);
        await peerConnection.setRemoteDescription(remoteDesc);
        console.log('[WebRTC] Resposta remota definida.');
      } catch (err) {
        console.error('[WebRTC] Erro ao setar resposta:', err);
      }
    } else {
      console.log(`[WebRTC] Estado atual: ${peerConnection.signalingState}. Aguardando oferta local ser finalizada para processar reposta.`);
      pendingAnswer = answer;
    }
  }
});

ipcRenderer.on('webrtc-ice-candidate', async (event, candidate) => {
  if (peerConnection) {
    try {
      await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
      console.log('[WebRTC] ICE Candidate adicionado.');
    } catch (e) {
      console.error('[WebRTC] Erro ICE:', e);
    }
  }
});

ipcRenderer.on('stop-webrtc', () => {
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localStream = null;
  }
  pendingAnswer = null;
});
