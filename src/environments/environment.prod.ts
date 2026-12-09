export const environment = {
  production: true,
  // Same-origin: vercel.json rewrites /api/* to the Backend, so the browser never makes a cross-origin (CORS) call.
  apiUrl: '/api',
  apiHost: 'https://alhendalcompany-001-site8.jtempurl.com',
  /** Subscription Module runs on an in-memory mock until the final API contracts arrive. See src/app/subscriptions/core/api.ts. */
  subscriptionMock: false,
};
