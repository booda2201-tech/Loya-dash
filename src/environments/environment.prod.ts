export const environment = {
  production: true,
  apiUrl: 'https://alhendalcompany-001-site8.jtempurl.com/api',
  apiHost: 'https://alhendalcompany-001-site8.jtempurl.com',
  /** Cashier runs on a localStorage mock until the /Cashier endpoints exist. See docs/cashier-api.md. */
  cashierMock: true,
  /** Subscription Module runs on an in-memory mock until the final API contracts arrive. See src/app/subscriptions/core/api.ts. */
  subscriptionMock: true,
  /** Sign-in accepted by the mock only. Remove together with the mock. */
  cashierMockLogin: { username: 'cashier', password: 'bubble2026', name: 'كاشير Bubble Hope' },
};
