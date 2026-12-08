// Bộ hạng mục mặc định (tham khảo Money Keeper) – có thể thêm/sửa/ẩn trong app
const EXPENSE = [
  ['🍜', 'Ăn uống', [['🛒', 'Đi chợ/siêu thị'], ['🍽️', 'Ăn tiệm'], ['☕', 'Cà phê/đồ uống'], ['🥐', 'Ăn sáng'], ['🛵', 'Đặt đồ ăn']]],
  ['🏠', 'Nhà cửa', [['🔑', 'Tiền nhà'], ['💡', 'Điện'], ['🚿', 'Nước'], ['🌐', 'Internet'], ['🔥', 'Gas'], ['🛠️', 'Sửa chữa nhà'], ['🧺', 'Giúp việc/giặt ủi']]],
  ['🚗', 'Đi lại', [['⛽', 'Xăng xe'], ['🚕', 'Grab/Taxi'], ['🅿️', 'Gửi xe'], ['🔧', 'Bảo dưỡng xe'], ['✈️', 'Vé máy bay/tàu xe']]],
  ['🛍️', 'Mua sắm', [['👗', 'Quần áo'], ['👟', 'Giày dép/phụ kiện'], ['🧴', 'Mỹ phẩm'], ['🪑', 'Đồ gia dụng'], ['💻', 'Đồ điện tử']]],
  ['📱', 'Dịch vụ sinh hoạt', [['📞', 'Cước điện thoại'], ['📺', 'Subscription (Netflix, Spotify…)'], ['☁️', 'Phần mềm/Cloud']]],
  ['💊', 'Sức khoẻ', [['🏥', 'Khám chữa bệnh'], ['💊', 'Thuốc'], ['🏋️', 'Thể thao/Gym'], ['🛡️', 'Bảo hiểm']]],
  ['🎉', 'Hưởng thụ', [['🧳', 'Du lịch'], ['🎬', 'Phim/giải trí'], ['🎵', 'Concert/sự kiện'], ['💅', 'Làm đẹp'], ['📷', 'Sở thích']]],
  ['📚', 'Phát triển bản thân', [['🎓', 'Học phí/khoá học'], ['📖', 'Sách'], ['📝', 'Thi cử/hồ sơ']]],
  ['🎁', 'Hiếu hỉ', [['💒', 'Cưới hỏi'], ['🎀', 'Quà tặng'], ['🙏', 'Ma chay/thăm hỏi'], ['❤️', 'Từ thiện']]],
  ['👨‍👩‍👧', 'Gia đình', [['🏡', 'Gửi bố mẹ'], ['🐾', 'Thú cưng']]],
  ['🏦', 'Phí & lãi', [['🧾', 'Phí ngân hàng'], ['💳', 'Phí/lãi thẻ tín dụng'], ['📉', 'Lãi vay']]],
  ['📦', 'Chi khác', []],
];
const INCOME = [
  ['💼', 'Lương', []],
  ['🏆', 'Thưởng', []],
  ['💻', 'Thu nhập phụ/Freelance', []],
  ['📈', 'Lãi đầu tư', []],
  ['🎁', 'Được tặng', []],
  ['↩️', 'Hoàn tiền', []],
  ['📦', 'Thu khác', []],
];

export function defaultCategories() {
  const out = [];
  let order = 0;
  const add = (type, list, prefix) => list.forEach(([icon, name, kids], i) => {
    const id = `${prefix}${i + 1}`;
    out.push({ id, type, name, icon, parentId: '', order: order++, hidden: false });
    kids.forEach(([ci, cn], j) => out.push({ id: `${id}_${j + 1}`, type, name: cn, icon: ci, parentId: id, order: order++, hidden: false }));
  });
  add('expense', EXPENSE, 'ce');
  add('income', INCOME, 'ci');
  return out;
}

export const ACCOUNT_TYPES = {
  cash: { label: 'Tiền mặt', icon: '💵' },
  bank: { label: 'Tài khoản ngân hàng', icon: '🏦' },
  ewallet: { label: 'Ví điện tử', icon: '📲' },
  credit: { label: 'Thẻ tín dụng', icon: '💳' },
  other: { label: 'Khác', icon: '👛' },
  saving: { label: 'Quỹ tích luỹ (mục tiêu tiết kiệm)', icon: '🐷' },
  invest: { label: 'Đầu tư (quỹ, chứng khoán, crypto, bảo hiểm…)', icon: '📈' },
};
// Tài khoản dùng để tính "số dư đầu/cuối tháng" trong Bảng ngân sách tháng
export const LIQUID_TYPES = ['cash', 'bank', 'ewallet', 'credit', 'other'];
// Nhóm mặc định của hạng mục chi cha (đổi được trong app)
export const DEFAULT_FIXED = ['ce2', 'ce5', 'ce10', 'ce11'];
export const EXP_GROUPS = { fixed: 'Chi cố định', variable: 'Chi linh hoạt' };

export const TX_TYPES = {
  expense: { label: 'Chi tiền', short: 'Chi', sign: -1 },
  income: { label: 'Thu tiền', short: 'Thu', sign: 1 },
  transfer: { label: 'Chuyển khoản', short: 'Chuyển', sign: 0 },
  lend: { label: 'Cho vay', short: 'Cho vay', sign: -1 },
  borrow: { label: 'Đi vay', short: 'Đi vay', sign: 1 },
  collect: { label: 'Thu nợ', short: 'Thu nợ', sign: 1 },
  repay: { label: 'Trả nợ', short: 'Trả nợ', sign: -1 },
};
export const DEBT_TYPES = ['lend', 'borrow', 'collect', 'repay'];
