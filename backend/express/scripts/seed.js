import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { config } from '../src/config.js';
import { Cart, Category, Food, User } from '../src/models.js';
import { menuItems, categories } from '../../../frontend/src/data/menuData.js';

await mongoose.connect(config.mongodbUri);

const categoryMap = new Map();
for (let index = 0; index < categories.length; index += 1) {
  if (categories[index] === 'All') continue;
  const category = await Category.findOneAndUpdate(
    { name: categories[index] },
    { name: categories[index], description: `Cafe 90 ${categories[index]}`, displayOrder: index },
    { upsert: true, new: true },
  );
  categoryMap.set(category.name, category._id);
}

for (const item of menuItems) {
  const categoryId = categoryMap.get(item.category);
  if (!categoryId) continue;
  await Food.findOneAndUpdate(
    { name: item.name },
    {
      category: categoryId,
      name: item.name,
      description: item.desc,
      price: item.price,
      imageUrl: item.img,
      dietType: item.type,
      isAvailable: true,
    },
    { upsert: true, new: true, runValidators: true },
  );
}

const seedUsers = [
  ['admin@cafe90.com', 'Super Admin', '9876543210', 'admin', 'admincafe90'],
  ['delivery@cafe90.com', 'Rahul Dravid', '9876543211', 'delivery_partner', 'delivery123'],
  ['customer@cafe90.com', 'John Doe', '9876543212', 'customer', 'customer123'],
];

for (const [email, fullName, phone, role, password] of seedUsers) {
  let user = await User.findOne({ email });
  if (!user) {
    user = await User.create({ email, fullName, phone, role, passwordHash: await bcrypt.hash(password, 12) });
  }
  if (role === 'customer') await Cart.findOneAndUpdate({ user: user._id }, { user: user._id }, { upsert: true, new: true });
  console.log(`Seeded ${role}: ${email}`);
}

console.log(`Seeded ${await Category.countDocuments()} categories and ${await Food.countDocuments()} dishes.`);
await mongoose.disconnect();
