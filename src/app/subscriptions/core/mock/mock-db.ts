import { addDays, cairoDate } from '../dates';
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
  PlanBenefit,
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
  /** Template for future periods. Editing it never changes periods already sold. */
  benefits: PlanBenefit[];
  active: boolean;
  createdAt: string;
}

/** A benefit copied onto a paid period when it was sold (its id is the periodBenefitId). */
export interface PeriodBenefitRec {
  id: string;
  planBenefitId: string;
  def: PlanBenefit;
}

export interface BranchRec extends Branch {
  address: Loc;
  phone: string;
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
  email?: string | null;
  createdAt: string;
}

export interface PeriodRec {
  id: string;
  start: string;
  end: string;
  amount: number;
  benefits: PeriodBenefitRec[];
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
  periodBenefitId: string;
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
  branches: BranchRec[];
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
  /** The customer the preview session signs in as (holds cards of two merchants). */
  meCustomer: string;
  seq: number;
}

export const ADMIN_ID = 'admin';
export const ADMIN_NAME = 'Super Admin';
/** The cashier the preview session signs in as. */
export const ME_CASHIER = 'c1';
/** The merchant account the preview session signs in as. */
export const ME_MERCHANT = 'm1';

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
      branch('b1', 'm1', loc('حدائق الأهرام', 'Hadayek El-Ahram'), loc('البوابة الرابعة، حدائق الأهرام', 'Gate 4, Hadayek El-Ahram'), '01001112201', true),
      branch('b2', 'm1', loc('فيل أب', 'Fill Up'), loc('محطة فيل أب، طريق الواحات', 'Fill Up station, Wahat Road'), '01001112202', true),
      branch('b3', 'm1', loc('زويل', 'Zewail'), loc('مدينة زويل، الشيخ زايد', 'Zewail City, Sheikh Zayed'), '01001112203', true),
      branch('b4', 'm2', loc('فورتو كار سنتر', 'Forto Car Center'), loc('المحور المركزي، 6 أكتوبر', 'Central Axis, 6th of October'), '01221113301', true),
      branch('b5', 'm2', loc('الشيخ زايد', 'Sheikh Zayed'), loc('الحي السادس عشر، الشيخ زايد', 'District 16, Sheikh Zayed'), '01221113302', true),
      branch('b6', 'm3', loc('مدينة نصر', 'Nasr City'), loc('شارع عباس العقاد', 'Abbas El-Akkad St.'), '01111114401', true),
      branch('b7', 'm3', loc('مصر الجديدة', 'Heliopolis'), loc('ميدان الكوربة', 'Korba Square'), '01111114402', false),
    ],
    plans: [
      plan('p1', 'm1', loc('باقة الفطار', 'Breakfast Plan'), loc('وجبة فطار مجانية كل يوم لمدة شهر.', 'A free breakfast every day for a month.'), 30, 299, true, [
        benefit('pb1', loc('وجبة فطار مجانية', 'Free breakfast'), 'freeQuantity', null, null, 'daily', 1, 1),
      ]),
      plan('p2', 'm1', loc('باقة الفطار بلس', 'Breakfast Plus'), loc('فطار يومي وخصم على الطلبات لمدة شهرين.', 'Daily breakfast and a discount on orders for two months.'), 60, 549, true, [
        benefit('pb2', loc('وجبة فطار مجانية', 'Free breakfast'), 'freeQuantity', null, null, 'daily', 1, 1),
        benefit('pb3', loc('خصم على الطلبات', 'Order discount'), 'percentageDiscount', 15, null, 'unlimited', null, 2),
        benefit('pb4', loc('مشروب مجاني', 'Free drink'), 'freeQuantity', null, null, 'weekly', 2, 3),
      ]),
      plan('p3', 'm1', loc('باس نهاية الأسبوع', 'Weekend Pass'), loc('خطة موقوفة لعطلات نهاية الأسبوع.', 'Paused plan for weekends.'), 30, 199, false, [
        benefit('pb5', loc('مشروب نهاية الأسبوع', 'Weekend drink'), 'freeQuantity', null, null, 'weekly', 2, 1),
      ]),
      plan('p4', 'm2', loc('عضوية فورتو السنوية', 'Forto Annual Membership'), loc('خصومات على خدمات السيارة ووجبات مجانية لمدة سنة.', 'Car service discounts and free meals for a year.'), 365, 1000, true, [
        benefit('pb6', loc('غسيل السيارة', 'Car Washing'), 'percentageDiscount', 10, null, 'unlimited', null, 1),
        benefit('pb7', loc('صيانة السيارة', 'Car Maintenance'), 'percentageDiscount', 7, null, 'unlimited', null, 2),
        benefit('pb8', loc('حماية السيارة', 'Car Protection'), 'percentageDiscount', 20, null, 'unlimited', null, 3),
        benefit('pb9', loc('وجبات مجانية', 'Free Meals'), 'freeQuantity', null, null, 'perSubscription', 10, 4),
      ]),
      plan('p5', 'm2', loc('فورتو ربع سنوي', 'Forto Quarter'), loc('خصم على الغسيل وقسيمة شهرية لمدة ثلاثة أشهر.', 'A washing discount and a monthly voucher for three months.'), 90, 400, true, [
        benefit('pb10', loc('غسيل السيارة', 'Car Washing'), 'percentageDiscount', 10, null, 'unlimited', null, 1),
        benefit('pb11', loc('قسيمة شهرية', 'Monthly voucher'), 'fixedDiscount', null, 50, 'monthly', 1, 2),
      ]),
      plan('p6', 'm3', loc('بداية منعشة', 'Fresh Start'), loc('عصير يومي وخصم ثابت أسبوعي.', 'A daily juice and a weekly fixed discount.'), 30, 380, true, [
        benefit('pb12', loc('عصير مجاني', 'Free juice'), 'freeQuantity', null, null, 'daily', 1, 1),
        benefit('pb13', loc('خصم ساندوتش', 'Sandwich discount'), 'fixedDiscount', null, 20, 'weekly', 2, 2),
      ]),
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
    meCustomer: '',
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
      periods: [newPeriod(db, planRec, start, end)],
    };
    if (scenario === 'active' && random() < 0.3 && duration < 365) {
      const nextStart = addDays(end, 1);
      sub.periods.push(newPeriod(db, planRec, nextStart, addDays(nextStart, duration - 1)));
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

    if (scenario === 'active' && planRec.benefits.filter((item) => item.active).length > 1) {
      sample('multi', 'sample.multi', card.number);
    }

    // Redemption history: some days use one benefit, always within that benefit's limit.
    const period = sub.periods[0];
    const pushRedemption = (choice: PeriodBenefitRec, day: string, cancelled: boolean) => {
      db.redemptions.push({
        id: nextId('red'),
        subId: sub.id,
        periodBenefitId: choice.id,
        branchId: pick(branchesOf(card.merchantId)).id,
        at: at(day, day === today ? 8 : rnd(7, 20), rnd(0, 59)),
        byId: cashierOf(card.merchantId).id,
        status: cancelled ? 'cancelled' : 'completed',
        cancelReason: cancelled ? 'Scanned the wrong card' : null,
      });
      if (cancelled) {
        audit(db, adminEntry(db, 'cancelRedemption', card, customer.name, sub.id, 'completed', 'cancelled', 'Scanned the wrong card', day));
      }
    };
    const used = status === 'active' || status === 'expired' || scenario === 'blocked';
    if (used && period.benefits.length) {
      const last = status === 'expired' ? end : addDays(today, -1);
      const from = period.start < addDays(last, -60) ? addDays(last, -60) : period.start;
      for (let day = from; day <= last; day = addDays(day, 1)) {
        if (random() < 0.55) {
          const choice = pick(period.benefits);
          if (remainingOn(db, period, choice, day) !== 0) {
            pushRedemption(choice, day, random() < 0.02);
          }
        }
      }
      // Some cards already used a daily benefit today, so the "used today" answer can be previewed.
      const kept = db.samples.some((item) => (item.label === 'sample.active' || item.label === 'sample.multi') && item.value === card.number);
      const daily = period.benefits.find((item) => item.def.usageLimitType === 'daily');
      if (status === 'active' && scenario === 'active' && !kept && daily && period.benefits.length === 1 && random() < 0.4) {
        if (remainingOn(db, period, daily, today) !== 0) {
          pushRedemption(daily, today, false);
          sample('usedToday', 'sample.usedToday', card.number);
        }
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
      periods: [newPeriod(db, planRec, today, addDays(today, planRec.durationDays - 1))],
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

  // The preview customer: the holder of the first active Bubble Hope card, who also gets a Forto membership.
  const first = db.subs.find((sub) => sub.merchantId === 'm1' && sub.status === 'active');
  const forto = db.subs.find((sub) => sub.merchantId === 'm2' && sub.status === 'active' && !db.samples.some((item) => item.value === db.cards.find((card) => card.id === sub.cardId)?.number));
  if (first) {
    db.meCustomer = first.customerId;
    if (forto) {
      forto.customerId = first.customerId;
      const card = db.cards.find((item) => item.id === forto.cardId);
      if (card) {
        card.customerId = first.customerId;
      }
    }
  }

  db.audit.sort((a, b) => b.at.localeCompare(a.at));
  db.payments.sort((a, b) => b.at.localeCompare(a.at));
  db.redemptions.sort((a, b) => b.at.localeCompare(a.at));
  return db;
}

function plan(
  id: string,
  merchantId: string,
  name: Loc,
  description: Loc,
  durationDays: number,
  price: number,
  active: boolean,
  benefits: PlanBenefit[],
): Omit<PlanRec, 'createdAt'> {
  return { id, merchantId, name, description, durationDays, price, active, benefits };
}

function branch(id: string, merchantId: string, name: Loc, address: Loc, phone: string, active: boolean): BranchRec {
  return { id, merchantId, name, address, phone, active };
}

function benefit(
  id: string,
  name: Loc,
  type: PlanBenefit['type'],
  percentage: number | null,
  fixedAmount: number | null,
  usageLimitType: PlanBenefit['usageLimitType'],
  usageLimit: number | null,
  sortOrder: number,
): PlanBenefit {
  return { id, name, description: loc('', ''), type, percentage, fixedAmount, usageLimitType, usageLimit, sortOrder, active: true };
}

/** A new paid period keeps a copy of the plan's active benefits as they are at the time of sale. */
export function newPeriod(db: Db, planRec: PlanRec, start: string, end: string): PeriodRec {
  return {
    id: `per${(db.seq += 1)}`,
    start,
    end,
    amount: planRec.price,
    benefits: planRec.benefits
      .filter((item) => item.active)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((def) => ({
        id: `pbn${(db.seq += 1)}`,
        planBenefitId: def.id,
        def: { ...def, name: { ...def.name }, description: { ...def.description } },
      })),
  };
}

/** The usage window of a limited benefit on a given Cairo day (weeks start on Saturday), clipped to the period. */
export function usageWindow(def: PlanBenefit, period: { start: string; end: string }, day: string): { start: string; end: string } {
  let start = period.start;
  let end = period.end;
  if (def.usageLimitType === 'daily') {
    start = day;
    end = day;
  } else if (def.usageLimitType === 'weekly') {
    start = addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 1) % 7));
    end = addDays(start, 6);
  } else if (def.usageLimitType === 'monthly') {
    start = `${day.slice(0, 7)}-01`;
    const next = new Date(`${start}T12:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    end = addDays(next.toISOString().slice(0, 10), -1);
  }
  return { start: start < period.start ? period.start : start, end: end > period.end ? period.end : end };
}

export function usedIn(db: Db, periodBenefitId: string, window: { start: string; end: string }): number {
  return db.redemptions.filter((row) => {
    if (row.periodBenefitId !== periodBenefitId || row.status !== 'completed') {
      return false;
    }
    const day = cairoDate(new Date(row.at));
    return day >= window.start && day <= window.end;
  }).length;
}

/** Remaining uses in the window around `day`; null means unlimited. */
export function remainingOn(db: Db, period: PeriodRec, item: PeriodBenefitRec, day: string): number | null {
  if (item.def.usageLimitType === 'unlimited') {
    return null;
  }
  const window = usageWindow(item.def, period, day);
  return Math.max(0, (item.def.usageLimit ?? 0) - usedIn(db, item.id, window));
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
