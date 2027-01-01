import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

// 1. users
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  email: text('email').unique(),
  phone: text('phone').unique(),
  passwordHash: text('password_hash'),
  googleId: text('google_id').unique(),
  isOnboardingComplete: boolean('is_onboarding_complete').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. stores
export const stores = pgTable(
  'stores',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    address: text('address'),
    phone: text('phone'),
    pinHash: text('pin_hash').notNull(),
    isDemo: boolean('is_demo').default(false).notNull(),
    waMode: text('wa_mode').default('sandbox').notNull(), // 'sandbox' | 'real'
    waGatewayToken: text('wa_gateway_token'),
    ttsProvider: text('tts_provider').default('elevenlabs').notNull(), // 'elevenlabs' | 'webspeech'
    ttsAutoPlay: boolean('tts_auto_play').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('stores_owner_id_idx').on(table.ownerId)],
);

// 3. suppliers
export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    whatsappNumber: text('whatsapp_number').notNull(),
    specialtyCategories: jsonb('specialty_categories').default([]).notNull(),
    notes: text('notes'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('suppliers_store_id_idx').on(table.storeId)],
);

// 4. products
export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    defaultSupplierId: uuid('default_supplier_id').references(() => suppliers.id, {
      onDelete: 'set null',
    }),
    sku: text('sku').notNull(),
    name: text('name').notNull(),
    variant: text('variant'),
    aliases: jsonb('aliases').default([]).notNull(),
    category: text('category').notNull(),
    unit: text('unit').notNull(),
    packUnit: text('pack_unit'),
    packConversion: integer('pack_conversion').default(1).notNull(),
    sellPrice: integer('sell_price').notNull(),
    costPrice: integer('cost_price').notNull(),
    stock: integer('stock').default(0).notNull(),
    minStock: integer('min_stock').default(5).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('products_store_id_idx').on(table.storeId),
    index('products_sku_idx').on(table.sku),
    index('products_store_sku_idx').on(table.storeId, table.sku),
    index('products_default_supplier_id_idx').on(table.defaultSupplierId),
  ],
);

// 5. supplierPriceHistory
export const supplierPriceHistory = pgTable(
  'supplier_price_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    unitLabel: text('unit_label').notNull(),
    unitPrice: integer('unit_price').notNull(),
    purchaseOrderId: uuid('purchase_order_id'),
    recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  },
  (table) => [
    index('supplier_price_history_store_id_idx').on(table.storeId),
    index('supplier_price_history_supplier_product_idx').on(
      table.supplierId,
      table.productId,
    ),
  ],
);

// 6. customers
export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    phone: text('phone'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('customers_store_id_idx').on(table.storeId)],
);

// 7. transactions
export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    transactionCode: text('transaction_code').notNull(),
    customerId: uuid('customer_id').references(() => customers.id, {
      onDelete: 'set null',
    }),
    type: text('type').notNull(), // 'sale' | 'kasbon_payment'
    paymentMethod: text('payment_method').notNull(), // 'tunai' | 'kasbon'
    status: text('status').notNull(), // 'lunas' | 'kasbon' | 'dibatalkan'
    totalAmount: integer('total_amount').notNull(),
    totalCost: integer('total_cost').default(0).notNull(),
    paidAmount: integer('paid_amount').default(0).notNull(),
    dueDate: timestamp('due_date'),
    isCorrected: boolean('is_corrected').default(false).notNull(),
    source: text('source').notNull(), // 'voice' | 'manual'
    notes: text('notes'),
    cancelReason: text('cancel_reason'),
    cancelledAt: timestamp('cancelled_at'),
    lastRemindedAt: timestamp('last_reminded_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('transactions_store_id_idx').on(table.storeId),
    index('transactions_transaction_code_idx').on(table.transactionCode),
    index('transactions_store_created_at_idx').on(table.storeId, table.createdAt),
    index('transactions_customer_id_idx').on(table.customerId),
  ],
);

// 8. transactionItems
export const transactionItems = pgTable(
  'transaction_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    unitSnapshot: text('unit_snapshot').notNull(),
    qty: integer('qty').notNull(),
    sellPrice: integer('sell_price').notNull(),
    costPrice: integer('cost_price').notNull(),
    subtotal: integer('subtotal').notNull(),
  },
  (table) => [
    index('transaction_items_transaction_id_idx').on(table.transactionId),
    index('transaction_items_product_id_idx').on(table.productId),
  ],
);

// 9. kasbonPayments
export const kasbonPayments = pgTable(
  'kasbon_payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    transactionId: uuid('transaction_id').references(() => transactions.id, {
      onDelete: 'set null',
    }),
    amount: integer('amount').notNull(),
    source: text('source').notNull(), // 'voice' | 'manual'
    notes: text('notes'),
    paidAt: timestamp('paid_at').defaultNow().notNull(),
  },
  (table) => [
    index('kasbon_payments_store_id_idx').on(table.storeId),
    index('kasbon_payments_customer_id_idx').on(table.customerId),
    index('kasbon_payments_transaction_id_idx').on(table.transactionId),
  ],
);

// 10. purchaseOrders
export const purchaseOrders = pgTable(
  'purchase_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    poCode: text('po_code').notNull(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id),
    status: text('status').notNull(), // 'draft' | 'sent' | 'received' | 'cancelled'
    estimatedTotal: integer('estimated_total'),
    actualTotal: integer('actual_total'),
    waMessageDraft: text('wa_message_draft').notNull(),
    waModeUsed: text('wa_mode_used').notNull(), // 'sandbox' | 'real'
    sentAt: timestamp('sent_at'),
    receivedAt: timestamp('received_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('purchase_orders_store_id_idx').on(table.storeId),
    index('purchase_orders_po_code_idx').on(table.poCode),
    index('purchase_orders_supplier_id_idx').on(table.supplierId),
  ],
);

// 11. purchaseOrderItems
export const purchaseOrderItems = pgTable(
  'purchase_order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    purchaseOrderId: uuid('purchase_order_id')
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    qtyPacks: integer('qty_packs').notNull(),
    packUnit: text('pack_unit').notNull(),
    qtyBaseUnits: integer('qty_base_units').notNull(),
    receivedQtyPacks: integer('received_qty_packs'),
    refUnitPrice: integer('ref_unit_price'),
    actualUnitPrice: integer('actual_unit_price'),
  },
  (table) => [
    index('purchase_order_items_purchase_order_id_idx').on(table.purchaseOrderId),
    index('purchase_order_items_product_id_idx').on(table.productId),
  ],
);

// 12. stockOpnames
export const stockOpnames = pgTable(
  'stock_opnames',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    systemStock: integer('system_stock').notNull(),
    physicalStock: integer('physical_stock').notNull(),
    difference: integer('difference').notNull(),
    reason: text('reason'),
    source: text('source').notNull(), // 'voice' | 'manual'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('stock_opnames_store_id_idx').on(table.storeId),
    index('stock_opnames_product_id_idx').on(table.productId),
  ],
);

// 13. waSandboxMessages
export const waSandboxMessages = pgTable(
  'wa_sandbox_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    recipientName: text('recipient_name').notNull(),
    recipientPhone: text('recipient_phone').notNull(),
    messageType: text('message_type').notNull(), // 'restock_po' | 'kasbon_reminder'
    referenceId: text('reference_id'),
    messageBody: text('message_body').notNull(),
    status: text('status').default('sent_simulated').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('wa_sandbox_messages_store_id_idx').on(table.storeId)],
);

// 14. agentAuditLogs
export const agentAuditLogs = pgTable(
  'agent_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    actionSummary: text('action_summary').notNull(),
    toolName: text('tool_name'),
    referenceCode: text('reference_code'),
    inputSource: text('input_source').notNull(), // 'voice' | 'text'
    rawPrompt: text('raw_prompt'),
    riskLevel: text('risk_level').notNull(), // 'low' | 'medium' | 'high'
    approvalMethod: text('approval_method').notNull(), // 'voice_ok' | 'direct_click' | 'pin_verified' | 'none'
    status: text('status').notNull(), // 'pending' | 'processing' | 'approved' | 'cancelled'
    reasoning: text('reasoning'),
    actionPayload: jsonb('action_payload'),
    expiresAt: timestamp('expires_at'),
    payloadBefore: jsonb('payload_before'),
    payloadAfter: jsonb('payload_after'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('agent_audit_logs_store_id_idx').on(table.storeId),
    index('agent_audit_logs_status_idx').on(table.storeId, table.status),
  ],
);

// =====================
// DRIZZLE RELATIONS
// =====================

export const usersRelations = relations(users, ({ many }) => ({
  stores: many(stores),
}));

export const storesRelations = relations(stores, ({ one, many }) => ({
  owner: one(users, {
    fields: [stores.ownerId],
    references: [users.id],
  }),
  suppliers: many(suppliers),
  products: many(products),
  supplierPriceHistory: many(supplierPriceHistory),
  customers: many(customers),
  transactions: many(transactions),
  kasbonPayments: many(kasbonPayments),
  purchaseOrders: many(purchaseOrders),
  stockOpnames: many(stockOpnames),
  waSandboxMessages: many(waSandboxMessages),
  agentAuditLogs: many(agentAuditLogs),
}));

export const suppliersRelations = relations(suppliers, ({ one, many }) => ({
  store: one(stores, {
    fields: [suppliers.storeId],
    references: [stores.id],
  }),
  products: many(products),
  priceHistory: many(supplierPriceHistory),
  purchaseOrders: many(purchaseOrders),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  store: one(stores, {
    fields: [products.storeId],
    references: [stores.id],
  }),
  defaultSupplier: one(suppliers, {
    fields: [products.defaultSupplierId],
    references: [suppliers.id],
  }),
  supplierPriceHistory: many(supplierPriceHistory),
  transactionItems: many(transactionItems),
  purchaseOrderItems: many(purchaseOrderItems),
  stockOpnames: many(stockOpnames),
}));

export const supplierPriceHistoryRelations = relations(
  supplierPriceHistory,
  ({ one }) => ({
    store: one(stores, {
      fields: [supplierPriceHistory.storeId],
      references: [stores.id],
    }),
    supplier: one(suppliers, {
      fields: [supplierPriceHistory.supplierId],
      references: [suppliers.id],
    }),
    product: one(products, {
      fields: [supplierPriceHistory.productId],
      references: [products.id],
    }),
    purchaseOrder: one(purchaseOrders, {
      fields: [supplierPriceHistory.purchaseOrderId],
      references: [purchaseOrders.id],
    }),
  }),
);

export const customersRelations = relations(customers, ({ one, many }) => ({
  store: one(stores, {
    fields: [customers.storeId],
    references: [stores.id],
  }),
  transactions: many(transactions),
  kasbonPayments: many(kasbonPayments),
}));

export const transactionsRelations = relations(transactions, ({ one, many }) => ({
  store: one(stores, {
    fields: [transactions.storeId],
    references: [stores.id],
  }),
  customer: one(customers, {
    fields: [transactions.customerId],
    references: [customers.id],
  }),
  items: many(transactionItems),
  kasbonPayments: many(kasbonPayments),
}));

export const transactionItemsRelations = relations(transactionItems, ({ one }) => ({
  transaction: one(transactions, {
    fields: [transactionItems.transactionId],
    references: [transactions.id],
  }),
  product: one(products, {
    fields: [transactionItems.productId],
    references: [products.id],
  }),
}));

export const kasbonPaymentsRelations = relations(kasbonPayments, ({ one }) => ({
  store: one(stores, {
    fields: [kasbonPayments.storeId],
    references: [stores.id],
  }),
  customer: one(customers, {
    fields: [kasbonPayments.customerId],
    references: [customers.id],
  }),
  transaction: one(transactions, {
    fields: [kasbonPayments.transactionId],
    references: [transactions.id],
  }),
}));

export const purchaseOrdersRelations = relations(
  purchaseOrders,
  ({ one, many }) => ({
    store: one(stores, {
      fields: [purchaseOrders.storeId],
      references: [stores.id],
    }),
    supplier: one(suppliers, {
      fields: [purchaseOrders.supplierId],
      references: [suppliers.id],
    }),
    items: many(purchaseOrderItems),
    priceHistory: many(supplierPriceHistory),
  }),
);

export const purchaseOrderItemsRelations = relations(
  purchaseOrderItems,
  ({ one }) => ({
    purchaseOrder: one(purchaseOrders, {
      fields: [purchaseOrderItems.purchaseOrderId],
      references: [purchaseOrders.id],
    }),
    product: one(products, {
      fields: [purchaseOrderItems.productId],
      references: [products.id],
    }),
  }),
);

export const stockOpnamesRelations = relations(stockOpnames, ({ one }) => ({
  store: one(stores, {
    fields: [stockOpnames.storeId],
    references: [stores.id],
  }),
  product: one(products, {
    fields: [stockOpnames.productId],
    references: [products.id],
  }),
}));

export const waSandboxMessagesRelations = relations(
  waSandboxMessages,
  ({ one }) => ({
    store: one(stores, {
      fields: [waSandboxMessages.storeId],
      references: [stores.id],
    }),
  }),
);

export const agentAuditLogsRelations = relations(agentAuditLogs, ({ one }) => ({
  store: one(stores, {
    fields: [agentAuditLogs.storeId],
    references: [stores.id],
  }),
}));
