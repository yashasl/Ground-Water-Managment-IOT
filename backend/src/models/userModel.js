const { query } = require('../config/db');

const PUBLIC_COLUMNS = 'id, name, email, phone, address, role, account_status, created_at, updated_at';

const findByEmailWithPassword = async (email) => {
  const result = await query(
    `SELECT ${PUBLIC_COLUMNS}, password_hash
     FROM users
     WHERE email = ?
     LIMIT 1`,
    [email.toLowerCase()],
  );

  return result.rows[0] || null;
};

const findById = async (id) => {
  const result = await query(
    `SELECT ${PUBLIC_COLUMNS}
     FROM users
     WHERE id = ?
     LIMIT 1`,
    [id],
  );

  return result.rows[0] || null;
};

const createUser = async ({
  name,
  email,
  passwordHash,
  phone = null,
  address = null,
  role = 'user',
  accountStatus = 'active',
}) => {
  const result = await query(
    `INSERT INTO users (name, email, password_hash, phone, address, role, account_status)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     RETURNING ${PUBLIC_COLUMNS}`,
    [name, email.toLowerCase(), passwordHash, phone, address, role, accountStatus],
  );

  return result.rows[0];
};

const updateProfile = async (id, { name, phone, address }) => {
  const fields = [];
  const values = [];

  if (name !== undefined) {
    values.push(name);
    fields.push(`name = ?${values.length}`);
  }

  if (phone !== undefined) {
    values.push(phone);
    fields.push(`phone = ?${values.length}`);
  }

  if (address !== undefined) {
    values.push(address);
    fields.push(`address = ?${values.length}`);
  }

  if (fields.length === 0) {
    return findById(id);
  }

  values.push(id);
  const result = await query(
    `UPDATE users
     SET ${fields.join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?${values.length}
     RETURNING ${PUBLIC_COLUMNS}`,
    values,
  );

  return result.rows[0] || null;
};

const setAccountStatus = async (id, accountStatus) => {
  const result = await query(
    `UPDATE users
     SET account_status = ?2,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?1
     RETURNING ${PUBLIC_COLUMNS}`,
    [id, accountStatus],
  );

  return result.rows[0] || null;
};

const listUsers = async ({ search = '', role, accountStatus, limit = 50, offset = 0 } = {}) => {
  const conditions = [];
  const values = [];

  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(name LIKE ?${values.length} OR email LIKE ?${values.length})`);
  }

  if (role) {
    values.push(role);
    conditions.push(`role = ?${values.length}`);
  }

  if (accountStatus) {
    values.push(accountStatus);
    conditions.push(`account_status = ?${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countResult = await query(`SELECT COUNT(*) AS total FROM users ${whereClause}`, values);

  values.push(limit, offset);
  const result = await query(
    `SELECT ${PUBLIC_COLUMNS}
     FROM users
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT ?${values.length - 1} OFFSET ?${values.length}`,
    values,
  );

  return {
    users: result.rows,
    total: countResult.rows[0].total,
    limit,
    offset,
  };
};

module.exports = {
  findByEmailWithPassword,
  findById,
  createUser,
  updateProfile,
  setAccountStatus,
  listUsers,
};
