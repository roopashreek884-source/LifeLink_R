import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Roles
export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(), // 'donor' | 'seeker' | 'admin'
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Users (linked to Firebase Auth UID)
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull().default(''),
    phone: text('phone').notNull().default(''),
    roleId: integer('role_id')
      .references(() => roles.id)
      .notNull(),
    roleSelected: boolean('role_selected').notNull().default(false),
    accountStatus: text('account_status').notNull().default('active'), // 'active' | 'suspended'
    isSampleData: boolean('is_sample_data').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('users_role_id_idx').on(table.roleId)],
);

// 3. Blood Groups
export const bloodGroups = pgTable('blood_groups', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // A+, A-, B+, B-, AB+, AB-, O+, O-
  aboType: text('abo_type').notNull(),
  rhFactor: text('rh_factor').notNull(),
  description: text('description').notNull(),
});

// 4. Donor Profiles
export const donorProfiles = pgTable(
  'donor_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    bloodGroupId: integer('blood_group_id')
      .references(() => bloodGroups.id)
      .notNull(),
    dateOfBirth: date('date_of_birth'),
    gender: text('gender').default(''),
    city: text('city').notNull(),
    state: text('state').notNull().default(''),
    address: text('address').notNull().default(''),
    availabilityStatus: text('availability_status').notNull().default('available'), // 'available' | 'unavailable' | 'deferred'
    isVerified: boolean('is_verified').notNull().default(false),
    verifiedByUserId: integer('verified_by_user_id').references(() => users.id),
    verifiedAt: timestamp('verified_at'),
    visibilityConsent: boolean('visibility_consent').notNull().default(false),
    lastDonationDate: date('last_donation_date'),
    medicalNotes: text('medical_notes').notNull().default(''),
    isSampleData: boolean('is_sample_data').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('donor_profiles_blood_group_idx').on(table.bloodGroupId),
    index('donor_profiles_city_idx').on(table.city),
    index('donor_profiles_search_idx').on(
      table.bloodGroupId,
      table.availabilityStatus,
      table.isVerified,
      table.visibilityConsent,
    ),
  ],
);

// 5. Seeker Profiles
export const seekerProfiles = pgTable('seeker_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  organizationName: text('organization_name').notNull().default(''),
  city: text('city').notNull().default(''),
  state: text('state').notNull().default(''),
  emergencyContactName: text('emergency_contact_name').notNull().default(''),
  emergencyContactPhone: text('emergency_contact_phone').notNull().default(''),
  isSampleData: boolean('is_sample_data').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 6. Blood Requests
export const bloodRequests = pgTable(
  'blood_requests',
  {
    id: serial('id').primaryKey(),
    requesterUserId: integer('requester_user_id')
      .references(() => users.id)
      .notNull(),
    bloodGroupId: integer('blood_group_id')
      .references(() => bloodGroups.id)
      .notNull(),
    unitsRequired: integer('units_required').notNull(),
    hospitalName: text('hospital_name').notNull(),
    hospitalCity: text('hospital_city').notNull(),
    hospitalAddress: text('hospital_address').notNull().default(''),
    patientReference: text('patient_reference').notNull(),
    urgency: text('urgency').notNull().default('urgent'), // 'routine' | 'urgent' | 'critical'
    contactPhone: text('contact_phone').notNull(),
    neededByDate: date('needed_by_date').notNull(),
    notes: text('notes').notNull().default(''),
    status: text('status').notNull().default('pending'), // 'pending' | 'searching' | 'donor_responded' | 'fulfilled' | 'cancelled' | 'expired'
    isSampleData: boolean('is_sample_data').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('blood_requests_status_idx').on(table.status),
    index('blood_requests_group_idx').on(table.bloodGroupId),
    index('blood_requests_requester_idx').on(table.requesterUserId),
  ],
);

// 7. Blood Request Status History (Audit lifecycle)
export const bloodRequestStatusHistory = pgTable(
  'blood_request_status_history',
  {
    id: serial('id').primaryKey(),
    requestId: integer('request_id')
      .references(() => bloodRequests.id, { onDelete: 'cascade' })
      .notNull(),
    previousStatus: text('previous_status'),
    newStatus: text('new_status').notNull(),
    changedByUserId: integer('changed_by_user_id')
      .references(() => users.id)
      .notNull(),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('request_history_request_idx').on(table.requestId)],
);

// 8. Donor Responses
export const donorResponses = pgTable(
  'donor_responses',
  {
    id: serial('id').primaryKey(),
    requestId: integer('request_id')
      .references(() => bloodRequests.id, { onDelete: 'cascade' })
      .notNull(),
    donorProfileId: integer('donor_profile_id')
      .references(() => donorProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('offered'), // 'offered' | 'declined' | 'accepted_by_seeker' | 'rejected_by_seeker' | 'withdrawn'
    message: text('message').notNull().default(''),
    respondedAt: timestamp('responded_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('donor_responses_request_donor_uq').on(table.requestId, table.donorProfileId),
  ],
);

// 9. Donation Camps
export const donationCamps = pgTable(
  'donation_camps',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    organizer: text('organizer').notNull(),
    venue: text('venue').notNull(),
    city: text('city').notNull(),
    address: text('address').notNull(),
    campDate: date('camp_date').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    capacity: integer('capacity').notNull(),
    status: text('status').notNull().default('upcoming'), // 'upcoming' | 'ongoing' | 'completed' | 'archived'
    createdByUserId: integer('created_by_user_id')
      .references(() => users.id)
      .notNull(),
    isSampleData: boolean('is_sample_data').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('donation_camps_date_status_idx').on(table.campDate, table.status)],
);

// 10. Camp Registrations
export const campRegistrations = pgTable(
  'camp_registrations',
  {
    id: serial('id').primaryKey(),
    campId: integer('camp_id')
      .references(() => donationCamps.id, { onDelete: 'cascade' })
      .notNull(),
    donorProfileId: integer('donor_profile_id')
      .references(() => donorProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('registered'), // 'registered' | 'attended' | 'cancelled'
    registeredAt: timestamp('registered_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('camp_registrations_camp_donor_uq').on(table.campId, table.donorProfileId),
  ],
);

// 11. Donations
export const donations = pgTable(
  'donations',
  {
    id: serial('id').primaryKey(),
    donorProfileId: integer('donor_profile_id')
      .references(() => donorProfiles.id)
      .notNull(),
    requestId: integer('request_id').references(() => bloodRequests.id),
    campId: integer('camp_id').references(() => donationCamps.id),
    bloodGroupId: integer('blood_group_id')
      .references(() => bloodGroups.id)
      .notNull(),
    unitsDonated: integer('units_donated').notNull().default(1),
    donationDate: date('donation_date').notNull(),
    location: text('location').notNull(),
    verificationStatus: text('verification_status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected'
    verifiedByUserId: integer('verified_by_user_id').references(() => users.id),
    verifiedAt: timestamp('verified_at'),
    notes: text('notes').notNull().default(''),
    isSampleData: boolean('is_sample_data').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('donations_donor_date_location_uq').on(
      table.donorProfileId,
      table.donationDate,
      table.location,
    ),
    index('donations_status_idx').on(table.verificationStatus),
  ],
);

// 12. Blood Inventory
export const bloodInventory = pgTable(
  'blood_inventory',
  {
    id: serial('id').primaryKey(),
    bloodGroupId: integer('blood_group_id')
      .references(() => bloodGroups.id)
      .notNull(),
    componentType: text('component_type').notNull().default('whole_blood'), // 'whole_blood' | 'packed_rbc' | 'platelets' | 'plasma'
    unitsAvailable: integer('units_available').notNull().default(0),
    collectionDate: date('collection_date').notNull(),
    expiryDate: date('expiry_date').notNull(),
    storageLocation: text('storage_location').notNull(),
    status: text('status').notNull().default('available'), // 'available' | 'reserved' | 'expired' | 'depleted'
    updatedByUserId: integer('updated_by_user_id').references(() => users.id),
    isSampleData: boolean('is_sample_data').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('blood_inventory_group_idx').on(table.bloodGroupId),
    index('blood_inventory_expiry_idx').on(table.expiryDate),
  ],
);

// 13. Inventory Transactions (Audit trail for every stock mutation)
export const inventoryTransactions = pgTable(
  'inventory_transactions',
  {
    id: serial('id').primaryKey(),
    inventoryId: integer('inventory_id')
      .references(() => bloodInventory.id, { onDelete: 'cascade' })
      .notNull(),
    transactionType: text('transaction_type').notNull(), // 'in' | 'out' | 'adjustment' | 'expired'
    unitsDelta: integer('units_delta').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    reason: text('reason').notNull(),
    performedByUserId: integer('performed_by_user_id')
      .references(() => users.id)
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('inventory_tx_inventory_idx').on(table.inventoryId)],
);

// 14. Announcements
export const announcements = pgTable(
  'announcements',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    audience: text('audience').notNull().default('all'), // 'all' | 'donors' | 'seekers' | 'admins'
    status: text('status').notNull().default('draft'), // 'draft' | 'published' | 'archived'
    publishedAt: timestamp('published_at'),
    createdByUserId: integer('created_by_user_id')
      .references(() => users.id)
      .notNull(),
    isSampleData: boolean('is_sample_data').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('announcements_status_idx').on(table.status)],
);

// 15. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    category: text('category').notNull(), // 'registration' | 'verification' | 'request' | 'response' | 'camp' | 'announcement' | 'account'
    title: text('title').notNull(),
    message: text('message').notNull(),
    linkPath: text('link_path').notNull().default(''),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_read_idx').on(table.userId, table.isRead)],
);

// 16. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    details: jsonb('details').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_created_idx').on(table.createdAt)],
);

// 17. Contact Messages (from public homepage inquiry form)
export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('new'), // 'new' | 'reviewed' | 'resolved'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
