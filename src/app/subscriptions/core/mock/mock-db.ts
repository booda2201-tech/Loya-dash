import { addDays, cairoDate } from '../../../core/config/cashier';
import {
  AuditEntry,
  Branch,
  CardStatus,
  Loc,
  Merchant,
  PaymentChannel,
  PaymentOperation,
  PaymentStatus,
  PhoneIssue,
  RedemptionStatus,
  SubscriptionStatus,
} from '../models';

/**
 * In-memory stand-in for the Backend. It holds the state AND the rules (eligibility, dates, status
 * changes) so the screens can be exercised end to end. None of this logic belongs in the real UI:
 * when the API arrives the screens keep reading flags and messages, exactly as they do from this mock.
 */

export interface PlanRec {
  id: string;
  merchantId: string;
  name: Loc;
  description: Loc;
  durationDays: number;
  price: number;
  dailyBenefit: Loc;
  active: boolean;
  createdAt: string;
}

export interface CardRec {
  id: string;
  number: string;
  merchantId: string;
  planId: string;
  batchId: string;
  status: CardStatus;
  createdAt: string;
  subId: string | null;
  customerId: string | null;
  activationDate: string | null;
  qr: string;
}

export interface CustRec {
  id: string;
  name: string;
  phone: string;
  createdAt: string;
}

export interface PeriodRec {
  id: string;
  start: string;
  end: string;
  amount: number;
}

export interface SubRec {
  id: string;
  customerId: string;
  merchantId: string;
  planId: string;
  cardId: string;
  status: SubscriptionStatus;
  periods: PeriodRec[];
}

export interface PayRec {
  id: string;
  ref: string;
  subId: string;
  branchId: string;
  amount: number;
  op: PaymentOperation;
  channel: PaymentChannel;
  status: PaymentStatus;
  byId: string;
  at: string;
}

export interface RedRec {
  id: string;
  subId: string;
  branchId: string;
  at: string;
  byId: string;
  status: RedemptionStatus;
  cancelReason: string | null;
}

export interface BatchRec {
  id: string;
  code: string;
  merchantId: string;
  planId: string;
  quantity: number;
  createdAt: string;
  byId: string;
  exports: number;
  lastExportedAt: string | null;
}

export interface CashierRec {
  id: string;
  name: string;
  login: string;
  merchantId: string;
  branchIds: string[];
  enabled: boolean;
  createdAt: string;
}

export interface ReplRec {
  id: string;
  subId: string;
  oldNumber: string;
  newNumber: string;
  reason: string;
  by: string;
  at: string;
}

export interface Db {
  merchants: Merchant[];
  branches: Branch[];
  plans: PlanRec[];
  cards: CardRec[];
  customers: CustRec[];
  subs: SubRec[];
  payments: PayRec[];
  redemptions: RedRec[];
  batches: BatchRec[];
  cashiers: CashierRec[];
  replacements: ReplRec[];
  audit: AuditEntry[];
  issues: PhoneIssue[];
  samples: { label: string; value: string }[];
  seq: number;
}

export const ADMIN_ID = 'admin';
export const ADMIN_NAME = 'Super Admin';
/** The cashier the preview session signs in as. */
export const ME_CASHIER = 'c1';

const NAMES = [
  'أحمد محمد', 'محمود السيد', 'سارة عادل', 'منى حسن', 'كريم فتحي', 'ياسمين علي', 'عمر خالد', 'نورهان سمير',
  'هاني مصطفى', 'دينا إبراهيم', 'تامر عبد الله', 'لمياء رضا', 'مصطفى كامل', 'هبة الله يوسف', 'إسلام ناجي',
  'رنا طارق', 'بسمة وجدي', 'أيمن زكريا', 'ملك شريف', 'وليد صلاح', 'جميلة فؤاد', 'حسام الدين', 'آية ماهر',
  'زياد أشرف', 'ريم سعيد', 'عبد الرحمن نبيل', 'شهد عصام', 'مازن هشام', 'فرح حمدي', 'يوسف جمال', 'مريم عزت',
  'خالد رمضان', 'سلمى أنور', 'طارق الشاذلي', 'ندى بدر', 'باسل عمرو', 'جنى مدحت', 'سيف الإسلام', 'ليلى حافظ',
  'أمير لطفي',
];

function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const loc = (ar: string, en: string): Loc => ({ ar, en });

/** Cairo wall-clock time to an ISO instant (Cairo is UTC+2 for the mock; DST is irrelevant here). */
export function at(day: string, hour: number, minute = 0): string {
  return new Date(`${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+02:00`).toISOString();
}

export function buildDb(): Db {
  const random = rng(20261209);
  const rnd = (min: number, max: number) => Math.floor(random() * (max - min + 1)) + min;
  const pick = <T>(rows: T[]): T => rows[Math.floor(random() * rows.length)];
  const today = cairoDate();

  const db: Db = {
    merchants: [
      { id: 'm1', name: loc('بابل هوب', 'Bubble Hope'), initials: 'BH', active: true },
      { id: 'm2', name: loc('فورتو', 'Forto'), initials: 'FT', active: true },
      { id: 'm3', name: loc('كيوي بيكري', 'Kiwi Bakery'), initials: 'KB', active: true },
    ],
    branches: [
      { id: 'b1', merchantId: 'm1', name: loc('حدائق الأهرام', 'Hadayek El-Ahram'), active: true },
      { id: 'b2', merchantId: 'm1', name: loc('فيل أب', 'Fill Up'), active: true },
      { id: 'b3', merchantId: 'm1', name: loc('زويل', 'Zewail'), active: true },
      { id: 'b4', merchantId: 'm2', name: loc('المعادي', 'Maadi'), active: true },
      { id: 'b5', merchantId: 'm2', name: loc('الشيخ زايد', 'Sheikh Zayed'), active: true },
      { id: 'b6', merchantId: 'm3', name: loc('مدينة نصر', 'Nasr City'), active: true },
      { id: 'b7', merchantId: 'm3', name: loc('مصر الجديدة', 'Heliopolis'), active: false },
    ],
    plans: [
      plan('p1', 'm1', loc('نادي الصباح', 'Morning Club'), loc('مشروب صباحي يومي لمدة شهر.', 'A morning drink every day for a month.'), 30, 450, loc('مشروب صباحي مجاني يوميًا', 'Free morning drink daily'), true),
      plan('p2', 'm1', loc('نادي الصباح بلس', 'Morning Club Plus'), loc('مشروب وسناك يوميًا لمدة شهرين.', 'A drink and a snack every day for two months.'), 60, 800, loc('مشروب + سناك يوميًا', 'Drink + snack daily'), true),
      plan('p3', 'm1', loc('باس نهاية الأسبوع', 'Weekend Pass'), loc('خطة موقوفة لعطلات نهاية الأسبوع.', 'Paused plan for weekends.'), 30, 250, loc('مشروب في عطلة الأسبوع', 'Weekend drink'), false),
      plan('p4', 'm2', loc('قهوة فورتو اليومية', 'Forto Daily Coffee'), loc('قهوة مختصة كل يوم لمدة شهر.', 'A specialty coffee every day for a month.'), 30, 600, loc('قهوة مختصة يوميًا', 'Specialty coffee daily'), true),
      plan('p5', 'm2', loc('فورتو ربع سنوي', 'Forto Quarter'), loc('قهوة يوميًا لمدة ثلاثة أشهر بسعر مخفض.', 'Daily coffee for three months at a lower price.'), 90, 1500, loc('قهوة مختصة يوميًا', 'Specialty coffee daily'), true),
      plan('p6', 'm3', loc('بداية منعشة', 'Fresh Start'), loc('عصير وساندوتش إفطار يوميًا.', 'Juice and a breakfast sandwich every day.'), 30, 380, loc('عصير + ساندوتش', 'Juice + sandwich'), true),
    ].map((row) => ({ ...row, createdAt: at(addDays(today, -rnd(90, 160)), 11) })),
    cards: [],
    customers: [],
    subs: [],
    payments: [],
    redemptions: [],
    batches: [],
    cashiers: [
      { id: 'c1', name: 'منى عادل', login: 'mona.adel', merchantId: 'm1', branchIds: ['b1', 'b2'], enabled: true, createdAt: at(addDays(today, -120), 10) },
      { id: 'c2', name: 'عمر حسن', login: 'omar.hassan', merchantId: 'm1', branchIds: ['b2'], enabled: true, createdAt: at(addDays(today, -100), 10) },
      { id: 'c3', name: 'سلمى نبيل', login: 'salma.nabil', merchantId: 'm1', branchIds: ['b3'], enabled: false, createdAt: at(addDays(today, -90), 10) },
      { id: 'c4', name: 'كريم فتحي', login: 'karim.fathy', merchantId: 'm2', branchIds: ['b4', 'b5'], enabled: true, createdAt: at(addDays(today, -80), 10) },
      { id: 'c5', name: 'ندى سمير', login: 'nada.samir', merchantId: 'm2', branchIds: [], enabled: true, createdAt: at(addDays(today, -40), 10) },
      { id: 'c6', name: 'يوسف علي', login: 'youssef.ali', merchantId: 'm3', branchIds: ['b6'], enabled: true, createdAt: at(addDays(today, -60), 10) },
    ],
    replacements: [],
    audit: [],
    issues: [],
    samples: [],
    seq: 1000,
  };

  const prefix: Record<string, string> = { m1: 'BH', m2: 'FT', m3: 'KB' };
  const counters: Record<string, number> = { m1: 0, m2: 0, m3: 0 };
  const batchSpec: [string, string, number, number][] = [
    ['m1', 'p1', 44, 70],
    ['m1', 'p2', 22, 40],
    ['m1', 'p3', 6, 20],
    ['m2', 'p4', 26, 60],
    ['m2', 'p5', 14, 30],
    ['m3', 'p6', 30, 50],
  ];

  batchSpec.forEach(([merchantId, planId, quantity, daysAgo], index) => {
    const batchId = `bt${index + 1}`;
    const created = addDays(today, -daysAgo);
    db.batches.push({
      id: batchId,
      code: `BATCH-${prefix[merchantId]}-${String(index + 1).padStart(3, '0')}`,
      merchantId,
      planId,
      quantity,
      createdAt: at(created, 12),
      byId: ADMIN_ID,
      exports: index % 3 === 0 ? 2 : 1,
      lastExportedAt: at(addDays(created, 1), 9),
    });
    for (let i = 0; i < quantity; i += 1) {
      counters[merchantId] += 1;
      db.cards.push({
        id: `cd-${merchantId}-${counters[merchantId]}`,
        number: `${prefix[merchantId]}-${String(counters[merchantId]).padStart(6, '0')}`,
        merchantId,
        planId,
        batchId,
        status: 'unassigned',
        createdAt: at(created, 12),
        subId: null,
        customerId: null,
        activationDate: null,
        qr: secret(prefix[merchantId], counters[merchantId]),
      });
    }
  });

  let customerIndex = 0;
  const makeCustomer = (): string => {
    const name = NAMES[customerIndex % NAMES.length];
    customerIndex += 1;
    const id = `cu${customerIndex}`;
    db.customers.push({
      id,
      name: customerIndex > NAMES.length ? `${name} ${customerIndex}` : name,
      phone: `01${pick(['0', '1', '2', '5'])}${String(rnd(10000000, 99999999))}`,
      createdAt: at(addDays(today, -rnd(5, 80)), 14),
    });
    return id;
  };

  const sampleSeen = new Set<string>();
  const sample = (key: string, label: string, number: string) => {
    if (!sampleSeen.has(key)) {
      sampleSeen.add(key);
      db.samples.push({ label, value: number });
    }
  };

  const nextId = (head: string) => `${head}${(db.seq += 1)}`;
  const branchesOf = (merchantId: string) => db.branches.filter((item) => item.merchantId === merchantId && item.active);
  const cashierOf = (merchantId: string) => pick(db.cashiers.filter((item) => item.merchantId === merchantId && item.enabled && item.branchIds.length));

  const addPayment = (sub: SubRec, period: PeriodRec, op: PaymentOperation, status: PaymentStatus, channel: PaymentChannel, whenDay: string): PayRec => {
    const cashier = cashierOf(sub.merchantId);
    const row: PayRec = {
      id: nextId('pay'),
      ref: `PAY-${String(db.seq).padStart(6, '0')}`,
      subId: sub.id,
      branchId: pick(cashier.branchIds),
      amount: period.amount,
      op,
      channel,
      status,
      byId: cashier.id,
      at: at(whenDay, rnd(8, 20), rnd(0, 59)),
    };
    db.payments.push(row);
    return row;
  };

  const build = (card: CardRec, scenario: string): void => {
    const planRec = db.plans.find((item) => item.id === card.planId) as PlanRec;
    if (scenario === 'unassigned') {
      return;
    }
    if (scenario === 'disabled') {
      card.status = 'disabled';
      sample('disabled', 'sample.disabled', card.number);
      return;
    }
    const customerId = makeCustomer();
    const duration = planRec.durationDays;
    let start: string;
    let end: string;
    let status: SubscriptionStatus = 'active';
    let cardStatus: CardStatus = 'active';

    if (scenario === 'expired') {
      end = addDays(today, -rnd(3, 40));
      start = addDays(end, -(duration - 1));
      status = 'expired';
      cardStatus = 'expired';
    } else if (scenario === 'notStarted') {
      start = addDays(today, rnd(3, 9));
      end = addDays(start, duration - 1);
      status = 'notStarted';
    } else if (scenario === 'terminated') {
      start = addDays(today, -rnd(8, 20));
      end = addDays(start, duration - 1);
      status = 'terminated';
      cardStatus = 'revoked';
    } else {
      start = addDays(today, -rnd(2, Math.max(3, Math.min(duration - 4, 24))));
      end = addDays(start, duration - 1);
      if (scenario === 'suspended') {
        status = 'suspended';
      }
      if (scenario === 'blocked' || scenario === 'blockedSuspended') {
        cardStatus = 'blocked';
        status = scenario === 'blockedSuspended' ? 'suspended' : 'active';
      }
    }

    const sub: SubRec = {
      id: nextId('sub'),
      customerId,
      merchantId: card.merchantId,
      planId: card.planId,
      cardId: card.id,
      status,
      periods: [{ id: nextId('per'), start, end, amount: planRec.price }],
    };
    if (scenario === 'active' && random() < 0.3) {
      const nextStart = addDays(end, 1);
      sub.periods.push({ id: nextId('per'), start: nextStart, end: addDays(nextStart, duration - 1), amount: planRec.price });
    }
    db.subs.push(sub);
    card.subId = sub.id;
    card.customerId = customerId;
    card.status = cardStatus;
    card.activationDate = start > today ? addDays(today, -1) : start;

    sub.periods.forEach((period, index) => {
      const op: PaymentOperation = index === 0 ? 'activation' : 'renewal';
      const channel: PaymentChannel = random() < 0.15 ? 'digital' : 'cash';
      const day = index === 0 ? (start > today ? addDays(today, -1) : start) : addDays(today, -1);
      addPayment(sub, period, op, 'confirmed', channel, day);
    });

    const customer = db.customers.find((item) => item.id === customerId) as CustRec;
    const bm = db.merchants.find((item) => item.id === card.merchantId) as Merchant;
    audit(db, {
      operation: 'activateCard',
      merchant: bm.name,
      branch: db.branches.find((item) => item.id === db.payments[db.payments.length - 1].branchId)?.name ?? null,
      customerName: customer.name,
      cardNumber: card.number,
      subscriptionRef: sub.id,
      performedBy: db.cashiers.find((item) => item.id === db.payments[db.payments.length - 1].byId)?.name ?? ADMIN_NAME,
      previousStatus: 'unassigned',
      newStatus: 'active',
      reason: null,
      at: at(start > today ? addDays(today, -1) : start, 10),
    });

    if (scenario === 'active') {
      sample('active', 'sample.active', card.number);
    }
    if (scenario === 'suspended') {
      sample('suspended', 'sample.suspended', card.number);
      audit(db, adminEntry(db, 'suspendSubscription', card, customer.name, sub.id, 'active', 'suspended', 'Payment dispute under review', addDays(today, -2)));
    }
    if (scenario === 'blocked' || scenario === 'blockedSuspended') {
      sample('blocked', 'sample.blocked', card.number);
      audit(db, adminEntry(db, 'blockCard', card, customer.name, sub.id, 'active', 'blocked', 'Card reported lost by customer', addDays(today, -3)));
    }
    if (scenario === 'expired') {
      sample('expired', 'sample.expired', card.number);
    }
    if (scenario === 'notStarted') {
      sample('notStarted', 'sample.notStarted', card.number);
    }
    if (scenario === 'terminated') {
      sample('terminated', 'sample.terminated', card.number);
      audit(db, adminEntry(db, 'terminateSubscription', card, customer.name, sub.id, 'active', 'terminated', 'Customer requested permanent cancellation', addDays(today, -4)));
    }

    // Redemption history for periods that have already run.
    const redeemable = status === 'active' || status === 'expired' || scenario === 'blocked';
    if (redeemable) {
      const from = start;
      const last = status === 'expired' ? end : addDays(today, -1);
      for (let day = from; day <= last; day = addDays(day, 1)) {
        if (random() < 0.62) {
          const branch = pick(branchesOf(card.merchantId));
          const who = cashierOf(card.merchantId);
          db.redemptions.push({
            id: nextId('red'),
            subId: sub.id,
            branchId: branch.id,
            at: at(day, rnd(7, 11), rnd(0, 59)),
            byId: who.id,
            status: random() < 0.02 ? 'cancelled' : 'completed',
            cancelReason: null,
          });
          const last = db.redemptions[db.redemptions.length - 1];
          if (last.status === 'cancelled') {
            last.cancelReason = 'Scanned the wrong card';
            audit(db, adminEntry(db, 'cancelRedemption', card, customer.name, sub.id, 'completed', 'cancelled', last.cancelReason, day));
          }
        }
      }
      // The card kept as the "active" sample stays redeemable today so that state can be previewed.
      const keptRedeemable = db.samples.some((item) => item.label === 'sample.active' && item.value === card.number);
      if (status === 'active' && scenario === 'active' && !keptRedeemable && random() < 0.4) {
        const branch = pick(branchesOf(card.merchantId));
        const who = cashierOf(card.merchantId);
        db.redemptions.push({
          id: nextId('red'),
          subId: sub.id,
          branchId: branch.id,
          at: at(today, rnd(7, 11), rnd(0, 59)),
          byId: who.id,
          status: 'completed',
          cancelReason: null,
        });
        sample('redeemedToday', 'sample.redeemedToday', card.number);
      }
    }
  };

  // Distribute scenarios by weight per merchant, deterministic.
  const weights: [string, number][] = [
    ['unassigned', 30],
    ['active', 36],
    ['expired', 8],
    ['notStarted', 3],
    ['suspended', 4],
    ['blocked', 4],
    ['blockedSuspended', 2],
    ['terminated', 3],
    ['disabled', 3],
  ];
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  const scenarioFor = (): string => {
    let roll = random() * total;
    for (const [name, weight] of weights) {
      roll -= weight;
      if (roll <= 0) {
        return name;
      }
    }
    return 'unassigned';
  };

  const original = [...db.cards];
  original.forEach((card, index) => {
    const planRec = db.plans.find((item) => item.id === card.planId) as PlanRec;
    // Cards printed for a paused plan stay unassigned: nothing new is sold on it.
    let scenario = planRec.active ? scenarioFor() : 'unassigned';
    if (index < 18 && planRec.active && card.merchantId === 'm1' && scenario === 'unassigned') {
      scenario = 'active';
    }
    build(card, scenario);
  });

  // Pending digital payments: a request exists, nothing is active until the payment is confirmed.
  const spare = db.cards.filter((card) => card.status === 'unassigned' && db.plans.find((item) => item.id === card.planId)?.active);
  [...spare.filter((card) => card.merchantId === 'm1').slice(0, 4), ...spare.filter((card) => card.merchantId === 'm2').slice(0, 2)].forEach((card) => {
    const planRec = db.plans.find((item) => item.id === card.planId) as PlanRec;
    const customerId = makeCustomer();
    const sub: SubRec = {
      id: nextId('sub'),
      customerId,
      merchantId: card.merchantId,
      planId: card.planId,
      cardId: card.id,
      status: 'notStarted',
      periods: [{ id: nextId('per'), start: today, end: addDays(today, planRec.durationDays - 1), amount: planRec.price }],
    };
    db.subs.push(sub);
    card.subId = sub.id;
    card.customerId = customerId;
    card.status = 'active';
    card.activationDate = null;
    const pay = addPayment(sub, sub.periods[0], 'activation', 'pending', 'digital', today);
    pay.at = at(today, rnd(8, 12), rnd(0, 59));
    sample('pending', 'sample.pending', card.number);
  });

  // Replaced cards: pick active subscriptions and move them onto a freshly printed card.
  const activeSubs = db.subs.filter((sub) => sub.status === 'active' && db.cards.find((card) => card.id === sub.cardId)?.status === 'active');
  activeSubs.slice(3, 7).forEach((sub, index) => {
    const oldCard = db.cards.find((card) => card.id === sub.cardId) as CardRec;
    counters[sub.merchantId] += 1;
    const next: CardRec = {
      ...oldCard,
      id: `cd-${sub.merchantId}-${counters[sub.merchantId]}`,
      number: `${prefix[sub.merchantId]}-${String(counters[sub.merchantId]).padStart(6, '0')}`,
      qr: secret(prefix[sub.merchantId], counters[sub.merchantId]),
      createdAt: at(addDays(today, -2), 12),
    };
    oldCard.status = 'replaced';
    oldCard.subId = sub.id;
    sub.cardId = next.id;
    next.subId = sub.id;
    db.cards.push(next);
    const customer = db.customers.find((item) => item.id === sub.customerId) as CustRec;
    db.replacements.push({
      id: nextId('rp'),
      subId: sub.id,
      oldNumber: oldCard.number,
      newNumber: next.number,
      reason: index % 2 ? 'Card damaged' : 'Card lost',
      by: ADMIN_NAME,
      at: at(addDays(today, -2), 13),
    });
    audit(db, adminEntry(db, 'replaceCard', next, customer.name, sub.id, 'active', 'active', 'Card lost', addDays(today, -2)));
    if (index === 0) {
      sample('replaced', 'sample.replaced', oldCard.number);
    }
  });

  db.batches.forEach((batch) => {
    const merchant = db.merchants.find((item) => item.id === batch.merchantId) as Merchant;
    audit(db, {
      operation: 'generateBatch',
      merchant: merchant.name,
      branch: null,
      customerName: null,
      cardNumber: null,
      subscriptionRef: batch.code,
      performedBy: ADMIN_NAME,
      previousStatus: null,
      newStatus: 'generated',
      reason: null,
      at: batch.createdAt,
    });
  });

  db.samples.unshift({ label: 'sample.unassigned', value: db.cards.find((card) => card.status === 'unassigned' && db.plans.find((p) => p.id === card.planId)?.active && card.merchantId === 'm1')?.number ?? '' });
  db.samples.push({ label: 'sample.invalid', value: 'XX-000000' });

  // Phone review queue (never merged automatically).
  const some = (n: number) => db.customers[n] ?? db.customers[0];
  db.issues = [
    {
      id: 'ph1',
      phone: some(2).phone,
      kind: 'conflicting',
      accounts: [
        { id: some(2).id, name: some(2).name, merchant: db.merchants[0].name },
        { id: some(9).id, name: some(9).name, merchant: db.merchants[1].name },
      ],
      note: loc('نفس رقم الموبايل مسجل على حسابين بأسماء مختلفة.', 'The same number is registered on two accounts with different names.'),
      detectedAt: at(addDays(today, -3), 9),
    },
    {
      id: 'ph2',
      phone: some(5).phone,
      kind: 'conflicting',
      accounts: [
        { id: some(5).id, name: some(5).name, merchant: db.merchants[0].name },
        { id: some(14).id, name: some(14).name, merchant: db.merchants[0].name },
        { id: some(17).id, name: some(17).name, merchant: db.merchants[2].name },
      ],
      note: loc('ثلاثة حسابات تشترك في الرقم نفسه.', 'Three accounts share the same number.'),
      detectedAt: at(addDays(today, -5), 15),
    },
    {
      id: 'ph3',
      phone: '0100123',
      kind: 'invalid',
      accounts: [{ id: some(11).id, name: some(11).name, merchant: db.merchants[1].name }],
      note: loc('الرقم قصير جدًا ولا يطابق صيغة الموبايل.', 'The number is too short to be a valid mobile.'),
      detectedAt: at(addDays(today, -7), 11),
    },
    {
      id: 'ph4',
      phone: '+20 10 5555 99XX',
      kind: 'invalid',
      accounts: [{ id: some(20).id, name: some(20).name, merchant: db.merchants[2].name }],
      note: loc('الرقم يحتوي على رموز غير رقمية.', 'The number contains non-digit characters.'),
      detectedAt: at(addDays(today, -2), 13),
    },
    {
      id: 'ph5',
      phone: some(7).phone,
      kind: 'review',
      accounts: [{ id: some(7).id, name: some(7).name, merchant: db.merchants[0].name }],
      note: loc('الحساب أُنشئ بدون تحقق من الرقم ويحتاج مراجعة.', 'Account was created without phone verification and needs review.'),
      detectedAt: at(addDays(today, -1), 10),
    },
  ];

  db.audit.sort((a, b) => b.at.localeCompare(a.at));
  db.payments.sort((a, b) => b.at.localeCompare(a.at));
  db.redemptions.sort((a, b) => b.at.localeCompare(a.at));
  return db;
}

function plan(id: string, merchantId: string, name: Loc, description: Loc, durationDays: number, price: number, dailyBenefit: Loc, active: boolean): Omit<PlanRec, 'createdAt'> {
  return { id, merchantId, name, description, durationDays, price, dailyBenefit, active };
}

function secret(prefix: string, n: number): string {
  // Looks like a secret token; deterministic so a re-export never changes a printed code.
  const body = Math.imul(n + 7919, 2654435761).toString(36).toUpperCase();
  return `LOYA-${prefix}-${body}${Math.imul(n, 40503).toString(36).toUpperCase()}`;
}

export function audit(db: Db, entry: Omit<AuditEntry, 'id'>): void {
  db.audit.push({ id: `au${(db.seq += 1)}`, ...entry });
}

function adminEntry(
  db: Db,
  operation: string,
  card: CardRec,
  customerName: string,
  subId: string,
  previous: string,
  next: string,
  reason: string,
  day: string,
): Omit<AuditEntry, 'id'> {
  const merchant = db.merchants.find((item) => item.id === card.merchantId) as Merchant;
  return {
    operation,
    merchant: merchant.name,
    branch: null,
    customerName,
    cardNumber: card.number,
    subscriptionRef: subId,
    performedBy: ADMIN_NAME,
    previousStatus: previous,
    newStatus: next,
    reason,
    at: at(day, 14, 20),
  };
}
