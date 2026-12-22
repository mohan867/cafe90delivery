import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { config } from '../config.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { Address, Cart, Category, Feedback, Food, Order, PricingRule, RevokedToken, User } from '../models.js';

const router = Router();
const ok = (res, data, message = 'Success', status = 200) => res.status(status).json({ data, message });
const fail = (res, message, code = 'BAD_REQUEST', status = 400, details) => res.status(status).json({ error: { message, code, ...(details ? { details } : {}) }, message });
const issueToken = (user) => jwt.sign({ sub: String(user._id), jti: randomUUID(), email: user.email, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
const publicUser = (user) => user.toJSON();

function setAuthCookie(res, token) {
  const secure = config.environment === 'production';
  res.cookie('auth_token', token, { httpOnly: true, secure, sameSite: secure ? 'none' : 'lax', maxAge: 24 * 60 * 60 * 1000 });
}

router.get('/health', (_req, res) => ok(res, { status: 'healthy', service: 'Cafe 90s REST API', version: '1.0.0' }, 'Cafe 90s API is running'));

router.post('/auth/register', async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;
    if (!name?.trim() || !email?.trim() || !password) return fail(res, 'Name, email and password are required', 'VALIDATION_ERROR', 422);
    if (password.length < 6) return fail(res, 'Password must be at least 6 characters', 'VALIDATION_ERROR', 422);
    const normalized = email.trim().toLowerCase();
    if (await User.exists({ email: normalized })) return fail(res, 'Email is already registered. Please login.', 'REGISTRATION_FAILED', 409);
    const user = await User.create({ fullName: name.trim(), email: normalized, passwordHash: await bcrypt.hash(password, 12), phone: phone?.trim() || '', role: 'customer' });
    await Cart.create({ user: user._id, items: [] });
    ok(res, { user: publicUser(user) }, 'Account created successfully!', 201);
  } catch (error) { fail(res, 'Registration failed due to a server error.', 'INTERNAL_SERVER_ERROR', 500); }
});

router.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email?.trim() || !password) return fail(res, 'Email and password are required', 'VALIDATION_ERROR', 422);
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user || !await bcrypt.compare(password, user.passwordHash)) return fail(res, 'Invalid email or password.', 'INVALID_CREDENTIALS', 401);
  if (!user.isActive) return fail(res, 'Invalid email or password.', 'INVALID_CREDENTIALS', 401);
  const token = issueToken(user);
  setAuthCookie(res, token);
  ok(res, { user: publicUser(user), token }, 'Login successful');
});

router.get('/auth/me', requireAuth, (req, res) => ok(res, { user: publicUser(req.user) }));
router.post('/auth/logout', requireAuth, async (req, res) => {
  try { const payload = jwt.decode(req.token); if (payload?.jti) await RevokedToken.create({ jti: payload.jti, expiresAt: new Date((payload.exp || 0) * 1000) }); } catch {}
  res.clearCookie('auth_token');
  ok(res, null, 'Logged out successfully');
});
router.post('/auth/refresh', requireAuth, (req, res) => {
  const token = issueToken(req.user);
  setAuthCookie(res, token);
  ok(res, { user: publicUser(req.user), token }, 'Token refreshed successfully');
});

router.get('/auth/addresses', requireAuth, async (req, res) => {
  const addresses = await Address.find({ user: req.user._id }).sort({ createdAt: -1 });
  ok(res, addresses.map((a) => ({ id: String(a._id), label: a.label, address_line: a.addressLine, latitude: a.latitude, longitude: a.longitude, created_at: a.createdAt })));
});
router.post('/auth/addresses', requireAuth, async (req, res) => {
  const addressLine = req.body.address_line?.trim();
  if (!addressLine) return fail(res, 'Address line is required.', 'VALIDATION_ERROR', 400);
  const list = await Address.find({ user: req.user._id });
  if (list.length >= 5) return fail(res, 'Maximum limit of 5 saved locations reached for your account.', 'MAX_LIMIT_REACHED', 400);
  const label = req.body.label?.trim() || 'Home';
  let address = list.find((a) => a.label.toLowerCase() === label.toLowerCase());
  if (address) { address.addressLine = addressLine; address.latitude = req.body.latitude; address.longitude = req.body.longitude; await address.save(); }
  else address = await Address.create({ user: req.user._id, label, addressLine, latitude: req.body.latitude, longitude: req.body.longitude });
  const updated = await Address.find({ user: req.user._id }).sort({ createdAt: -1 });
  ok(res, updated.map((a) => ({ id: String(a._id), label: a.label, address_line: a.addressLine, latitude: a.latitude, longitude: a.longitude })), address ? 'Location saved successfully!' : 'Success');
});
router.delete('/auth/addresses/:id', requireAuth, async (req, res) => {
  const removed = await Address.findOneAndDelete({ _id: req.params.id, user: req.user._id });
  if (!removed) return fail(res, 'Address not found', 'NOT_FOUND', 404);
  const updated = await Address.find({ user: req.user._id }).sort({ createdAt: -1 });
  ok(res, updated.map((a) => ({ id: String(a._id), label: a.label, address_line: a.addressLine, latitude: a.latitude, longitude: a.longitude })), 'Address deleted');
});

router.get('/food/categories', async (_req, res) => ok(res, await Category.find({ isActive: true }).sort({ displayOrder: 1 })));
router.get('/food', async (req, res) => {
  const query = {};
  if (req.query.category) query.category = (await Category.findOne({ name: req.query.category }))?._id;
  if (req.query.diet_type) query.dietType = req.query.diet_type;
  if (req.query.search) query.$or = [{ name: new RegExp(req.query.search, 'i') }, { description: new RegExp(req.query.search, 'i') }];
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
  const [items, total] = await Promise.all([Food.find(query).populate('category').sort({ name: 1 }).skip((page - 1) * limit).limit(limit), Food.countDocuments(query)]);
  ok(res, items.map((item) => item.toJSON()), 'Success', 200);
  res.locals.meta = { page, limit, total };
});
router.get('/food/:id', async (req, res) => {
  const item = await Food.findById(req.params.id).populate('category');
  if (!item) return fail(res, 'Food item not found', 'NOT_FOUND', 404);
  ok(res, item.toJSON());
});
router.post('/food', requireAuth, requireRole('admin'), async (req, res) => {
  if (!req.body.category_id || !req.body.name || req.body.price == null) return fail(res, 'Category, name and price are required', 'VALIDATION_ERROR', 422);
  const item = await Food.create({ category: req.body.category_id, name: req.body.name, description: req.body.description || '', price: req.body.price, imageUrl: req.body.image_url || '', dietType: req.body.diet_type || 'veg', isAvailable: req.body.is_available !== false });
  const populated = await item.populate('category');
  ok(res, populated.toJSON(), 'Food item created successfully', 201);
});
router.put('/food/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const update = {};
  if (req.body.category_id) update.category = req.body.category_id;
  if (req.body.name) update.name = req.body.name;
  if (req.body.description != null) update.description = req.body.description;
  if (req.body.price != null) update.price = req.body.price;
  if (req.body.image_url != null) update.imageUrl = req.body.image_url;
  if (req.body.diet_type) update.dietType = req.body.diet_type;
  if (req.body.is_available != null) update.isAvailable = req.body.is_available;
  const item = await Food.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true }).populate('category');
  if (!item) return fail(res, 'Food item not found', 'NOT_FOUND', 404);
  ok(res, item.toJSON(), 'Food item updated successfully');
});
router.delete('/food/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const item = await Food.findByIdAndDelete(req.params.id);
  if (!item) return fail(res, 'Food item not found', 'DELETE_FAILED', 400);
  ok(res, null, 'Food item deleted successfully');
});

async function cartResponse(userId) {
  let cart = await Cart.findOne({ user: userId }).populate('items.food');
  if (!cart) cart = await Cart.create({ user: userId, items: [] });
  let subtotal = 0;
  let count = 0;
  const items = cart.items.filter((i) => i.food).map((i) => {
    const line = i.food.price * i.quantity;
    subtotal += line; count += i.quantity;
    return { id: String(i._id), food_item_id: String(i.food._id), name: i.food.name, image_url: i.food.imageUrl, price: i.food.price, quantity: i.quantity, subtotal: line };
  });
  const deliveryFee = items.length ? 30 : 0;
  return { cart_id: String(cart._id), items, cart_count: count, subtotal: Math.round(subtotal * 100) / 100, delivery_fee: deliveryFee, total_amount: Math.round((subtotal + deliveryFee) * 100) / 100 };
}
router.get('/cart', requireAuth, requireRole('customer'), async (req, res) => ok(res, await cartResponse(req.user._id)));
router.post('/cart/items', requireAuth, requireRole('customer'), async (req, res) => {
  const quantity = Math.max(1, Number(req.body.quantity || 1));
  const food = await Food.findById(req.body.food_item_id);
  if (!food || !food.isAvailable) return fail(res, 'Food item is not available', 'ADD_TO_CART_FAILED', 400);
  const cart = await Cart.findOneAndUpdate({ user: req.user._id }, { $setOnInsert: { user: req.user._id, items: [] } }, { upsert: true, new: true });
  const existing = cart.items.find((i) => String(i.food) === String(food._id));
  if (existing) existing.quantity += quantity;
  else cart.items.push({ food: food._id, quantity });
  await cart.save();
  ok(res, await cartResponse(req.user._id), 'Item added to cart');
});
router.put('/cart/items/:itemId', requireAuth, requireRole('customer'), async (req, res) => {
  const quantity = Number(req.body.quantity);
  if (!Number.isFinite(quantity)) return fail(res, 'Quantity is required', 'VALIDATION_ERROR', 422);
  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart) return fail(res, 'Cart item not found', 'UPDATE_CART_FAILED', 400);
  const item = cart.items.id(req.params.itemId);
  if (!item) return fail(res, 'Cart item not found', 'UPDATE_CART_FAILED', 400);
  if (quantity <= 0) item.deleteOne(); else item.quantity = quantity;
  await cart.save();
  ok(res, await cartResponse(req.user._id), 'Cart quantity updated');
});
router.delete('/cart/items/:itemId', requireAuth, requireRole('customer'), async (req, res) => {
  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart) return fail(res, 'Cart item not found', 'REMOVE_CART_FAILED', 400);
  const item = cart.items.id(req.params.itemId);
  if (!item) return fail(res, 'Cart item not found', 'REMOVE_CART_FAILED', 400);
  item.deleteOne(); await cart.save();
  ok(res, await cartResponse(req.user._id), 'Item removed from cart');
});

router.post('/orders', requireAuth, requireRole('customer'), async (req, res) => {
  const key = req.headers['idempotency-key'] || req.body.idempotency_key;
  if (key) { const existing = await Order.findOne({ idempotencyKey: key }); if (existing) return ok(res, await orderDetails(existing)); }
  const cart = await Cart.findOne({ user: req.user._id }).populate('items.food');
  if (!cart || !cart.items.length) return fail(res, 'Cart is empty.', 'ORDER_FAILED', 400);
  const items = [];
  let subtotal = 0;
  for (const ci of cart.items) {
    if (!ci.food || !ci.food.isAvailable) return fail(res, `Item '${ci.food?.name || ci.food}' is currently unavailable`, 'ORDER_FAILED', 400);
    const line = ci.food.price * ci.quantity; subtotal += line;
    items.push({ food: ci.food._id, name: ci.food.name, unitPrice: ci.food.price, quantity: ci.quantity, subtotal: line });
  }
  const distance = req.body.delivery_latitude != null && req.body.delivery_longitude != null
    ? haversine(config.restaurantLat, config.restaurantLng, Number(req.body.delivery_latitude), Number(req.body.delivery_longitude)) : null;
  const deliveryFee = distance == null ? 30 : distance <= 5 ? 60 : distance <= 10 ? 100 : 100 + Math.ceil(distance - 10) * 10;
  const paymentMethod = String(req.body.payment_method || 'COD').toUpperCase();
  if (!['COD', 'CARD', 'UPI', 'NETBANKING'].includes(paymentMethod)) return fail(res, 'Invalid payment method.', 'ORDER_FAILED', 400);
  const order = await Order.create({ orderNumber: `ORD-${Date.now()}-${Math.floor(Math.random()*9000+1000)}`, idempotencyKey: key || null, customer: req.user._id, deliveryAddress: req.body.delivery_address, deliveryLandmark: req.body.delivery_landmark || '', deliveryLatitude: req.body.delivery_latitude, deliveryLongitude: req.body.delivery_longitude, deliveryDistanceKm: distance == null ? null : Math.round(distance * 100) / 100, subtotal, deliveryFee, totalAmount: subtotal + deliveryFee, paymentMethod, paymentStatus: paymentMethod === 'COD' ? 'PENDING' : 'COMPLETED', status: 'PENDING', items, timeline: [{ status: 'PENDING', changedBy: req.user._id, notes: key ? `Idempotency-Key: ${key}` : 'Order placed by customer' }] });
  cart.items = []; await cart.save();
  ok(res, await orderDetails(order), 'Order placed successfully!', 201);
});
router.get('/orders/my-orders', requireAuth, requireRole('customer'), async (req, res) => {
  const orders = await Order.find({ customer: req.user._id }).populate('customer deliveryPartner').sort({ createdAt: -1 });
  ok(res, await Promise.all(orders.map(orderDetails)));
});
router.get('/orders/all', requireAuth, requireRole('admin'), async (req, res) => {
  const query = req.query.status ? { status: req.query.status } : {};
  const orders = await Order.find(query).populate('customer deliveryPartner').sort({ createdAt: -1 });
  ok(res, await Promise.all(orders.map(orderDetails)));
});
router.get('/orders/:id', requireAuth, async (req, res) => {
  const order = await Order.findById(req.params.id).populate('customer deliveryPartner');
  if (!order) return fail(res, 'Order not found', 'NOT_FOUND', 404);
  if (req.user.role !== 'admin' && String(order.customer._id) !== String(req.user._id) && String(order.deliveryPartner?._id || '') !== String(req.user._id)) return fail(res, 'Unauthorized access to order', 'NOT_FOUND', 404);
  ok(res, await orderDetails(order));
});
router.post('/orders/:id/cancel', requireAuth, requireRole('customer'), async (req, res) => {
  const order = await Order.findOne({ _id: req.params.id, customer: req.user._id });
  if (!order) return fail(res, 'Order not found', 'CANCEL_FAILED', 400);
  if (order.status !== 'PENDING') return fail(res, `Order status is '${order.status}', which cannot be cancelled.`, 'CANCEL_FAILED', 400);
  if (Date.now() - order.createdAt.getTime() > 5 * 60 * 1000) { order.status = 'CONFIRMED'; await order.save(); return fail(res, 'Order can no longer be cancelled.', 'CANCEL_FAILED', 400); }
  order.status = 'CANCELLED'; order.timeline.push({ status: 'CANCELLED', changedBy: req.user._id, notes: 'Cancelled by customer within 5-minute window' }); await order.save();
  ok(res, await orderDetails(order), 'Order cancelled successfully!');
});
router.put('/orders/:id/status', requireAuth, requireRole('admin'), async (req, res) => {
  const allowed = ['PENDING','CONFIRMED','PREPARING','READY_FOR_PICKUP','OUT_FOR_DELIVERY','DELIVERED','CANCELLED'];
  if (!allowed.includes(req.body.status)) return fail(res, 'Invalid order status', 'UPDATE_STATUS_FAILED', 400);
  const order = await Order.findById(req.params.id);
  if (!order) return fail(res, 'Order not found', 'UPDATE_STATUS_FAILED', 400);
  order.status = req.body.status; order.timeline.push({ status: req.body.status, changedBy: req.user._id, notes: req.body.notes || `Order status updated to ${req.body.status}` }); await order.save();
  ok(res, await orderDetails(order), `Order status updated to ${req.body.status}`);
});

router.get('/delivery/available-pool', requireAuth, requireRole('delivery_partner'), async (_req, res) => {
  const orders = await Order.find({ deliveryPartner: null, status: { $in: ['PENDING','CONFIRMED','PREPARING','READY_FOR_PICKUP'] } }).sort({ createdAt: 1 });
  ok(res, await Promise.all(orders.map(orderPoolDetails)));
});
router.get('/delivery/assigned-orders', requireAuth, requireRole('delivery_partner'), async (req, res) => {
  const orders = await Order.find({ deliveryPartner: req.user._id }).populate('customer deliveryPartner').sort({ createdAt: -1 });
  ok(res, await Promise.all(orders.map(orderDetails)));
});
router.post('/delivery/orders/:orderId/claim', requireAuth, requireRole('delivery_partner'), async (req, res) => {
  const order = await Order.findOneAndUpdate({ _id: req.params.orderId, deliveryPartner: null, status: { $in: ['PENDING','CONFIRMED','PREPARING','READY_FOR_PICKUP'] } }, { $set: { deliveryPartner: req.user._id, status: 'OUT_FOR_DELIVERY' }, $push: { timeline: { status: 'OUT_FOR_DELIVERY', changedBy: req.user._id, notes: 'Task claimed by delivery partner' } } }, { new: true }).populate('customer deliveryPartner');
  if (!order) return fail(res, 'Too late! This task was already claimed or is not available.', 'TASK_CLAIM_FAILED', 409);
  req.user.partnerStatus = 'ON_DELIVERY'; await req.user.save();
  ok(res, await orderDetails(order), 'Order claimed successfully!');
});
router.put('/delivery/orders/:orderId/status', requireAuth, requireRole('delivery_partner'), async (req, res) => {
  const order = await Order.findOne({ _id: req.params.orderId, deliveryPartner: req.user._id });
  if (!order) return fail(res, 'Order is not assigned to you', 'UPDATE_FAILED', 400);
  if (!['OUT_FOR_DELIVERY','DELIVERED'].includes(req.body.status)) return fail(res, 'Invalid delivery status.', 'UPDATE_FAILED', 400);
  order.status = req.body.status; order.timeline.push({ status: req.body.status, changedBy: req.user._id, notes: `Delivery status updated to ${req.body.status}` }); await order.save();
  if (req.body.status === 'DELIVERED' && !await Order.exists({ deliveryPartner: req.user._id, status: { $in: ['OUT_FOR_DELIVERY','READY_FOR_PICKUP'] }, _id: { $ne: order._id } })) { req.user.partnerStatus = 'AVAILABLE'; await req.user.save(); }
  ok(res, await orderDetails(order), `Delivery status updated to ${req.body.status}`);
});
router.put('/delivery/status', requireAuth, requireRole('delivery_partner'), async (req, res) => {
  if (!['AVAILABLE','ON_LEAVE','OFF_DUTY'].includes(req.body.status)) return fail(res, 'Invalid status.', 'UPDATE_FAILED', 400);
  if (await Order.exists({ deliveryPartner: req.user._id, status: { $in: ['OUT_FOR_DELIVERY','READY_FOR_PICKUP'] } })) return fail(res, 'Cannot change work status while on an active delivery task.', 'UPDATE_FAILED', 400);
  req.user.partnerStatus = req.body.status; await req.user.save(); ok(res, publicUser(req.user), 'Partner availability updated');
});
router.get('/delivery/my-stats', requireAuth, requireRole('delivery_partner'), async (req, res) => {
  const delivered = await Order.find({ deliveryPartner: req.user._id, status: 'DELIVERED' });
  ok(res, { delivered_count: delivered.length, total_earnings: delivered.length * 40, partner_status: req.user.partnerStatus });
});
router.put('/delivery/location', requireAuth, requireRole('delivery_partner'), async (req, res) => {
  if (req.body.latitude == null || req.body.longitude == null) return fail(res, 'Latitude and longitude are required', 'VALIDATION_ERROR', 400);
  req.user.currentLatitude = req.body.latitude; req.user.currentLongitude = req.body.longitude; await req.user.save();
  ok(res, publicUser(req.user), 'Partner location updated');
});
router.put('/delivery/profile/avatar', requireAuth, requireRole('delivery_partner'), async (req, res) => {
  if (!req.body.avatar && !req.body.avatar_url) return fail(res, 'Avatar image data or URL is required', 'VALIDATION_ERROR', 400);
  req.user.avatarUrl = req.body.avatar_url || req.body.avatar; await req.user.save(); ok(res, publicUser(req.user), 'Profile picture updated successfully');
});

router.get('/admin/dashboard', requireAuth, requireRole('admin'), async (_req, res) => {
  const [orders, customers, partners, feedbacks] = await Promise.all([Order.find(), User.countDocuments({ role: 'customer' }), User.find({ role: 'delivery_partner' }), Feedback.countDocuments({ status: 'OPEN' })]);
  ok(res, { total_revenue: orders.filter((o) => o.status === 'DELIVERED').reduce((sum, o) => sum + o.totalAmount, 0), total_orders: orders.length, total_customers: customers, active_partners: partners.filter((p) => p.partnerStatus === 'AVAILABLE' || p.partnerStatus === 'ON_DELIVERY').length, new_feedbacks: feedbacks });
});
router.get('/admin/customers', requireAuth, requireRole('admin'), async (_req, res) => ok(res, (await User.find({ role: 'customer' }).sort({ createdAt: -1 })).map(publicUser)));
router.get('/admin/staff', requireAuth, requireRole('admin'), async (_req, res) => ok(res, (await User.find({ role: 'delivery_partner' }).sort({ createdAt: -1 })).map(publicUser)));
router.post('/admin/staff', requireAuth, requireRole('admin'), async (req, res) => {
  const normalized = req.body.email?.trim().toLowerCase();
  if (!req.body.name || !normalized || !req.body.password) return fail(res, 'Name, email and password are required', 'VALIDATION_ERROR', 422);
  if (await User.exists({ email: normalized })) return fail(res, 'Email is already registered.', 'CREATE_STAFF_FAILED', 409);
  const role = req.body.role === 'admin' ? 'admin' : 'delivery_partner';
  const staff = await User.create({ fullName: req.body.name, email: normalized, passwordHash: await bcrypt.hash(req.body.password, 12), phone: req.body.phone || '', role });
  ok(res, publicUser(staff), 'Staff created successfully', 201);
});
router.get('/admin/users/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) return fail(res, 'User not found', 'USER_NOT_FOUND', 404);
  ok(res, publicUser(user));
});
router.put('/admin/orders/:orderId/assign', requireAuth, requireRole('admin'), async (req, res) => {
  const partner = await User.findOne({ _id: req.body.delivery_partner_id, role: 'delivery_partner', isActive: true });
  if (!partner) return fail(res, 'Delivery partner not found', 'ASSIGN_FAILED', 400);
  const order = await Order.findByIdAndUpdate(req.params.orderId, { deliveryPartner: partner._id, status: 'READY_FOR_PICKUP' }, { new: true }).populate('customer deliveryPartner');
  if (!order) return fail(res, 'Order not found', 'ASSIGN_FAILED', 400);
  ok(res, await orderDetails(order), 'Order assigned to delivery partner');
});
router.post('/admin/contact', async (req, res) => {
  const { name, email, subject, message } = req.body;
  if (!name || !email || !subject || !message) return fail(res, 'All fields are required', 'INVALID_INPUT', 400);
  const feedback = await Feedback.create({ name, email, subject, message });
  ok(res, feedback, 'Feedback submitted successfully', 201);
});
router.get('/admin/feedback', requireAuth, requireRole('admin'), async (_req, res) => ok(res, await Feedback.find().sort({ createdAt: -1 })));
router.get('/admin/feedback/my-requests', requireAuth, async (req, res) => ok(res, await Feedback.find({ $or: [{ user: req.user._id }, { email: req.user.email }] }).sort({ createdAt: -1 })));
router.put('/admin/feedback/:id/status', requireAuth, requireRole('admin'), async (req, res) => {
  const feedback = await Feedback.findByIdAndUpdate(req.params.id, { status: req.body.status, adminReply: req.body.admin_reply || '' }, { new: true });
  if (!feedback) return fail(res, 'Feedback not found', 'UPDATE_FAILED', 400);
  ok(res, feedback, 'Feedback status updated');
});
router.post('/admin/menu/upload-image', requireAuth, requireRole('admin'), (req, res) => {
  const imageUrl = req.body.image || req.body.image_url;
  if (!imageUrl) return fail(res, 'No image provided', 'INVALID_INPUT', 400);
  ok(res, { image_url: imageUrl }, 'Image uploaded successfully');
});
router.get('/admin/pricing-rules', requireAuth, requireRole('admin'), async (_req, res) => {
  ok(res, await PricingRule.find({ isActive: true }).sort({ minDistanceKm: 1 }));
});
router.post('/admin/pricing-rules', requireAuth, requireRole('admin'), async (req, res) => {
  const rule = await PricingRule.create({
    name: req.body.name || 'Delivery charge',
    minDistanceKm: Number(req.body.min_distance_km ?? req.body.minDistanceKm ?? 0),
    maxDistanceKm: req.body.max_distance_km ?? req.body.maxDistanceKm ?? null,
    fee: Number(req.body.fee ?? 0),
    createdBy: req.user._id,
  });
  ok(res, rule, 'Pricing rule created successfully', 201);
});
router.put('/admin/pricing-rules/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const update = {};
  if (req.body.name != null) update.name = req.body.name;
  if (req.body.min_distance_km != null) update.minDistanceKm = Number(req.body.min_distance_km);
  if (req.body.max_distance_km != null) update.maxDistanceKm = req.body.max_distance_km;
  if (req.body.fee != null) update.fee = Number(req.body.fee);
  const rule = await PricingRule.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
  if (!rule) return fail(res, 'Pricing rule not found', 'UPDATE_FAILED', 404);
  ok(res, rule, 'Pricing rule updated successfully');
});

async function orderDetails(order) {
  await order.populate?.('customer deliveryPartner');
  const customer = order.customer && typeof order.customer === 'object' ? order.customer : null;
  const partner = order.deliveryPartner && typeof order.deliveryPartner === 'object' ? order.deliveryPartner : null;
  return { id: String(order._id), order_number: order.orderNumber, idempotency_key: order.idempotencyKey, customer_id: String(customer?._id || order.customer), customer_name: customer?.fullName || 'Customer', customer_phone: customer?.phone || '', delivery_partner_id: partner ? String(partner._id) : (order.deliveryPartner ? String(order.deliveryPartner) : null), assigned_to: partner?.fullName || null, partner_latitude: partner?.currentLatitude ?? null, partner_longitude: partner?.currentLongitude ?? null, delivery_address: order.deliveryAddress, delivery_landmark: order.deliveryLandmark || '', delivery_latitude: order.deliveryLatitude ?? null, delivery_longitude: order.deliveryLongitude ?? null, subtotal: order.subtotal, delivery_fee: order.deliveryFee, total_amount: order.totalAmount, payment_method: order.paymentMethod, payment_status: order.paymentStatus, status: order.status, items: order.items.map((i) => ({ id: String(i._id), food_item_id: i.food ? String(i.food) : null, name: i.name, unit_price: i.unitPrice, quantity: i.quantity, subtotal: i.subtotal })), timeline: order.timeline.map((t) => ({ id: randomUUID(), status: t.status, changed_by: t.changedBy ? String(t.changedBy) : null, notes: t.notes || '', timestamp: t.createdAt })), created_at: order.createdAt };
}
async function orderPoolDetails(order) {
  const d = await orderDetails(order);
  d.customer_phone = 'Masked (Unlocks upon claim)';
  d.delivery_latitude = null; d.delivery_longitude = null;
  d.delivery_address = d.delivery_landmark ? `Area: ${d.delivery_landmark}` : `Area: ${(d.delivery_address || '').split(',').slice(-2).join(', ')}`;
  return d;
}
function haversine(lat1, lng1, lat2, lng2) {
  const r = 6371, rad = (v) => v * Math.PI / 180;
  const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default router;
