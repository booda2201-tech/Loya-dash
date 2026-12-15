module.exports = [
  {
    context: ['/api'],
    target: 'https://alhendalcompany-001-site8.jtempurl.com',
    secure: true,
    changeOrigin: true,
    logLevel: 'info',
    timeout: 120000,
    proxyTimeout: 120000,
  },
];
