import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const timestamps = { timestamps: true };

const userSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  fullName: { type: String, required: true, trim: true },
  phone: { type: String, default: '' },
  role: { type: String, enum: ['customer', 'admin', 'delivery_partner'], default: 'customer', index: true },
  partnerStatus: { type: String, enum: ['AVAILABLE', 'ON_DELIVERY', 'ON_LEAVE', 'OFF_DUTY'], default: 'AVAILABLE' },
  currentLatitude: Number,
  currentLongitude: Number,
  avatarUrl: { type: String, default: '' },
  isActive: { type: Boolean, default: true },
}, timestamps);

userSchema.set('toJSON', {
  transform: (_doc, ret) => ({
    id: String(ret._id),
    email: ret.email,
    full_name: ret.fullName,
    phone: ret.phone || '',
    role: ret.role,
    partner_status: ret.partnerStatus,
    current_latitude: ret.currentLatitude ?? null,
    current_longitude: ret.currentLongitude ?? null,
    avatar_url: ret.avatarUrl || '',
    is_active: ret.isActive,
    created_at: ret.createdAt,
  }),
});

const addressSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  label: { type: String, default: 'Home', trim: true },
  addressLine: { type: String, required: true, trim: true },
  latitude: Number,
  longitude: Number,
}, timestamps);

const categorySchema = new Schema({
  name: { type: String, required: true, unique: true, trim: true },
  description: { type: String, default: '' },
  displayOrder: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
}, timestamps);

categorySchema.set('toJSON', { transform: (_doc, ret) => ({ id: String(ret._id), name: ret.name, description: ret.description, display_order: ret.displayOrder, is_active: ret.isActive }) });

const foodSchema = new Schema({
  category: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  price: { type: Number, required: true, min: 0 },
  imageUrl: { type: String, default: '' },
  dietType: { type: String, enum: ['veg', 'non-veg'], default: 'veg' },
  isAvailable: { type: Boolean, default: true },
}, timestamps);

foodSchema.set('toJSON', {
  transform: (_doc, ret) => ({
    id: String(ret._id),
    category_id: ret.category?._id ? String(ret.category._id) : String(ret.category),
    category_name: ret.category?.name || '',
    name: ret.name,
    description: ret.description,
    price: ret.price,
    image_url: ret.imageUrl || '',
    diet_type: ret.dietType,
    is_available: ret.isAvailable,
    created_at: ret.createdAt,
  }),
});

const cartItemSchema = new Schema({
  food: { type: Schema.Types.ObjectId, ref: 'Food', required: true },
  quantity: { type: Number, required: true, min: 1 },
}, { _id: true });

const cartSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  items: [cartItemSchema],
}, timestamps);

const orderSchema = new Schema({
  orderNumber: { type: String, required: true, unique: true },
  idempotencyKey: { type: String, default: null, unique: true, sparse: true },
  customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  deliveryPartner: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  deliveryAddress: { type: String, required: true },
  deliveryLandmark: { type: String, default: '' },
  deliveryLatitude: Number,
  deliveryLongitude: Number,
  deliveryDistanceKm: Number,
  subtotal: { type: Number, required: true },
  deliveryFee: { type: Number, required: true, default: 30 },
  totalAmount: { type: Number, required: true },
  paymentMethod: { type: String, enum: ['COD', 'CARD', 'UPI', 'NETBANKING'], default: 'COD' },
  paymentStatus: { type: String, enum: ['PENDING', 'COMPLETED', 'FAILED'], default: 'PENDING' },
  status: { type: String, enum: ['PENDING', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'], default: 'PENDING', index: true },
  items: [{
    food: { type: Schema.Types.ObjectId, ref: 'Food', default: null },
    name: { type: String, required: true },
    unitPrice: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
    subtotal: { type: Number, required: true },
  }],
  timeline: [{ status: String, changedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null }, notes: String, createdAt: { type: Date, default: Date.now } }],
}, timestamps);

const feedbackSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true },
  subject: { type: String, required: true },
  message: { type: String, required: true },
  user: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  status: { type: String, enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'], default: 'OPEN' },
  adminReply: { type: String, default: '' },
}, timestamps);

const revokedTokenSchema = new Schema({
  jti: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });

const pricingRuleSchema = new Schema({
  name: { type: String, required: true },
  minDistanceKm: { type: Number, default: 0 },
  maxDistanceKm: { type: Number, default: null },
  fee: { type: Number, required: true, min: 0 },
  isActive: { type: Boolean, default: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, timestamps);

export const User = model('User', userSchema);
export const Address = model('Address', addressSchema);
export const Category = model('Category', categorySchema);
export const Food = model('Food', foodSchema);
export const Cart = model('Cart', cartSchema);
export const Order = model('Order', orderSchema);
export const Feedback = model('Feedback', feedbackSchema);
export const RevokedToken = model('RevokedToken', revokedTokenSchema);
export const PricingRule = model('PricingRule', pricingRuleSchema);
