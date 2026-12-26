// Suspends the demo reviewers prisma/seed-reviews.ts created
// (demo-reviewer-N@seed.local), so they drop off the public leaderboard and
// their profiles stop being public. Nothing is deleted; --undo reverses it.
//
//   npm run seed:suspend-demo                                     # only lists, changes nothing
//   npm run seed:suspend-demo -- --apply --admin=<admin email>    # suspend
//   npm run seed:suspend-demo -- --undo  --admin=<admin email>    # reactivate
//
// Runs against DATABASE_URL (backend/.env unless overridden). The target
// host is printed first and --apply/--undo ask for confirmation. The admin
// is the account the audit log attributes the change to.
import { createInterface } from 'node:readline/promises';
import { PrismaClient } from '@prisma/client';

const SEED_EMAIL = /^demo-reviewer-\d+@seed\.local$/;
const CONFIRM_WORD = 'dong y';

const prisma = new PrismaClient();

function describeDatabase(): string {
  try {
    const url = new URL(process.env.DATABASE_URL ?? '');
    return `${url.host}${url.pathname}`;
  } catch {
    return '(không đọc được DATABASE_URL)';
  }
}

async function loadSeedAccounts() {
  const candidates = await prisma.user.findMany({
    where: { email: { endsWith: '@seed.local' } },
    include: { profile: true, role: true },
    orderBy: { createdAt: 'asc' },
  });
  // The email alone isn't enough to touch an account: a seed reviewer also
  // has no way to sign in and only the plain user role.
  const isSeedAccount = (u: (typeof candidates)[number]) =>
    SEED_EMAIL.test(u.email) && u.passwordHash === null && u.oauthProvider === 'none' && u.role.code === 'user';
  return {
    accounts: candidates.filter(isSeedAccount),
    skipped: candidates.filter((u) => !isSeedAccount(u)),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const undo = args.includes('--undo');
  const adminEmail = args.find((a) => a.startsWith('--admin='))?.slice('--admin='.length).trim().toLowerCase();
  const unknown = args.filter((a) => a !== '--apply' && a !== '--undo' && !a.startsWith('--admin='));
  if (unknown.length > 0) throw new Error(`Tham số không hợp lệ: ${unknown.join(', ')}`);
  if (apply && undo) throw new Error('Chỉ dùng một trong hai: --apply hoặc --undo.');

  console.log(`Database: ${describeDatabase()}\n`);

  const { accounts, skipped } = await loadSeedAccounts();
  const ids = accounts.map((u) => u.id);
  const visibleReviews = await prisma.review.findMany({
    where: {
      userId: { in: ids },
      status: 'published',
      deletedAt: null,
      restaurant: { deletedAt: null, status: { publicationStatus: 'published' } },
    },
    select: { userId: true, restaurant: { select: { name: true } } },
  });

  console.log(`Tài khoản demo: ${accounts.length}`);
  for (const u of accounts) {
    const count = visibleReviews.filter((r) => r.userId === u.id).length;
    console.log(`  ${u.status.padEnd(9)}  ${u.email.padEnd(30)}  ${u.profile?.displayName ?? '—'}  (${count} đánh giá đang hiển thị)`);
  }
  if (skipped.length > 0) {
    console.log(`\nBỏ qua ${skipped.length} tài khoản @seed.local không giống tài khoản do script seed tạo:`);
    for (const u of skipped) console.log(`  ${u.email} (${u.role.code}, ${u.status})`);
  }
  if (visibleReviews.length > 0) {
    const names = [...new Set(visibleReviews.map((r) => r.restaurant.name))];
    console.log(`\nLưu ý: khoá tài khoản KHÔNG ẩn ${visibleReviews.length} đánh giá demo đang hiển thị ở: ${names.join(', ')}`);
  }

  const from = undo ? 'suspended' : 'active';
  const to = undo ? 'active' : 'suspended';
  const targets = accounts.filter((u) => u.status === from);
  const verb = undo ? 'mở khoá' : 'khoá';
  console.log(`\nSẽ ${verb}: ${targets.length} tài khoản.`);

  if (!apply && !undo) {
    console.log('Đây là chạy thử, chưa thay đổi gì. Thêm --apply --admin=<email admin> để khoá.');
    return;
  }
  if (targets.length === 0) return;

  if (!adminEmail) throw new Error('Thiếu --admin=<email admin> (dùng để ghi nhật ký thao tác).');
  const admin = await prisma.user.findUnique({ where: { email: adminEmail }, include: { role: true } });
  if (!admin || admin.role.code !== 'admin' || admin.status !== 'active') {
    throw new Error(`${adminEmail} không phải tài khoản admin đang hoạt động trong database này.`);
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`Gõ "${CONFIRM_WORD}" để ${verb} ${targets.length} tài khoản trên ${describeDatabase()}: `);
  rl.close();
  // Accept "đồng ý" too — Vietnamese keyboards tend to add the accents.
  const normalized = answer.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  if (normalized !== CONFIRM_WORD) {
    console.log('Đã huỷ, chưa thay đổi gì.');
    return;
  }

  const targetIds = targets.map((u) => u.id);
  const [updated] = await prisma.$transaction([
    prisma.user.updateMany({ where: { id: { in: targetIds }, status: from }, data: { status: to } }),
    // Same action names AdminUserService writes for a manual suspend/reactivate.
    prisma.auditLog.createMany({
      data: targetIds.map((targetId) => ({
        actorId: admin.id,
        action: undo ? 'user.reactivate' : 'user.suspend',
        targetType: 'user',
        targetId,
        beforeState: { status: from },
        afterState: { status: to },
      })),
    }),
  ]);
  console.log(`Đã ${verb} ${updated.count} tài khoản.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
