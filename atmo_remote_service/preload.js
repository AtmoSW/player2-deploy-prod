const { ipcRenderer } = require('electron');

let peerConnection;
let localStream;
let pendingAnswer = null;

const configuration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
  ],
};

ipcRenderer.on('start-webrtc', async (_, hash) => {
  try {
    // Limpeza preventiva de qualquer sessão órfã
    if (peerConnection) {
      peerConnection.close();
      peerConnection = null;
    }
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
      localStream = null;
    }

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

    // Data channel para controle P2P (mouse/teclado direto, sem passar pelo servidor)
    const controlChannel = peerConnection.createDataChannel('control', { ordered: true });
    controlChannel.onopen = () => console.log('[DataChannel] Canal de controle P2P aberto');
    controlChannel.onmessage = (event) => {
      try {
        const action = JSON.parse(event.data);
        ipcRenderer.send('control-event', action);
      } catch (e) {
        console.error('[DataChannel] Erro ao parsear evento:', e);
      }
    };

    peerConnection.onicecandidate = (e) => {
      if (e.candidate) {
        ipcRenderer.send('send-webrtc-ice-candidate', { hash, candidate: e.candidate });
      }
    };

    peerConnection.oniceconnectionstatechange = () => {
      console.log(`[WebRTC] ICE Connection State: ${peerConnection.iceConnectionState}`);
      if (['failed', 'disconnected', 'closed'].includes(peerConnection.iceConnectionState)) {
        ipcRenderer.send('webrtc-state-update', { active: false });
      }
    };

    peerConnection.onconnectionstatechange = () => {
      console.log(`[WebRTC] Connection State: ${peerConnection.connectionState}`);
      if (['failed', 'closed'].includes(peerConnection.connectionState)) {
        ipcRenderer.send('webrtc-state-update', { active: false });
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

ipcRenderer.on('webrtc-answer', async (_, answer) => {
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

ipcRenderer.on('webrtc-ice-candidate', async (_, candidate) => {
  if (peerConnection && candidate) {
    try {
      await peerConnection.addIceCandidate(candidate);
      console.log('[WebRTC] ICE Candidate adicionado.');
    } catch (e) {
      console.warn('[WebRTC] ICE Candidate ignorado:', e.message);
    }
  }
});

ipcRenderer.on('stop-webrtc', (_) => {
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
ipcRenderer.on('update-status', (_, data) => {
  console.log('[WebRTC/UI] Atualizando status:', data);
  const socketBadge = document.getElementById('socket-status');
  const socketText = document.getElementById('socket-text');
  const deviceHash = document.getElementById('device-hash');
  const sessionStatus = document.getElementById('session-status');
  const remoteWarning = document.getElementById('remote-warning');

  if (!socketBadge) return; // Se a DOM não estiver pronta

  if (data.socketConnected) {
    socketBadge.className = 'status-badge status-online';
    socketText.innerText = 'Online';
  } else {
    socketBadge.className = 'status-badge status-offline';
    socketText.innerText = 'Desconectado';
  }

  if (data.hash) deviceHash.innerText = data.hash;

  if (data.webrtcActive) {
    sessionStatus.innerText = 'Usuário conectado';
    remoteWarning.style.display = 'block';
  } else {
    sessionStatus.innerText = 'Ninguém conectado';
    remoteWarning.style.display = 'none';
  }
});
