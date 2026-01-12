const axios = require('axios');
const https = require('https');

// Configuração centralizada do axios com interceptor para SSL
// Configura o httpsAgent uma única vez para todas as requisições
const httpsAgent = new https.Agent({ rejectUnauthorized: false });

axios.defaults.httpsAgent = httpsAgent;

module.exports = axios;
