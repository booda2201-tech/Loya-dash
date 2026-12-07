module.exports = [
  {
    context: ['/api'],
    target: 'https://alhendalcompany-001-site8.jtempurl.com',
    secure: false,
    changeOrigin: true,
    logLevel: 'debug',
    timeout: 120000,
    proxyTimeout: 120000,
  },
];
