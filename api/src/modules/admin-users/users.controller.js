import { createHash, randomBytes } from 'node:crypto'
import { ConflictError, ValidationError } from '../../core/errors.js'
import { requireUser } from '../../core/http.js'
import { created, message, ok } from '../../core/response.js'
import { sqlTimestamp, toIso } from '../../core/time.js'
import { ROLES } from '../../models/user.js'
import { hashPassword } from '../../services/password-hasher.js'
import { flag, pagination, paged, record, requireFound, runWrite, uuidParam, withoutNulls } from '../../services/admin/admin-support.js'

export const STAFF_ROLES = ['receptionist', 'doctor', 'admin']

const present = (row, app) => ({
  id: row.id,
  email: row.email,
  full_name: row.full_name,
  phone: row.phone ?? null,
  role: row.role,
  branch_id: row.branch_id ?? null,
  branch_name: row.branch_name ?? null,
  is_active: flag(row.is_active),
  email_verified: Boolean(row.email_verified_at),
  last_login_at: toIso(row.last_login_at ?? null, app.config.timezone),
  created_at: toIso(row.created_at ?? null, app.config.timezone),
})

const assertActiveBranch = async (app, branchId) => {
  const branch = await app.models.branches.find(branchId)
  if (branch === null || !flag(branch.is_active)) throw ValidationError.withField('branch_id', 'Choose an active branch.')
}

const assertNotLastAdmin = async (app, target, field) => {
  if (target.role === 'admin' && flag(target.is_active) && (await app.models.adminRepository.activeAdminCount()) <= 1) {
    throw ValidationError.withField(field, 'At least one active administrator must remain.')
  }
}

export const index = async (req, app) => {
  const [page, perPage, offset] = await pagination(req, app)
  const validated = await app.validate(req, {
    role: `nullable|in:${ROLES.join(',')}`,
    is_active: 'nullable|boolean',
    branch_id: 'nullable|uuid',
    q: 'nullable|string|max:80',
  })
  const filters = withoutNulls(validated)
  const repository = app.models.adminRepository
  const users = (await repository.users(filters, perPage, offset)).map((row) => present(row, app))
  return paged('users', users, await repository.userCount(filters), page, perPage)
}

export const store = async (req, app) => {
  const data = await app.validate(req, {
    email: 'required|email',
    full_name: 'required|name|min:2|max:120',
    phone: 'nullable|phone',
    role: `required|in:${STAFF_ROLES.join(',')}`,
    branch_id: 'nullable|uuid',
    password: 'required|password',
  })
  const branchId = data.role === 'receptionist' ? (data.branch_id ?? null) : null
  if (data.role === 'receptionist') {
    if (branchId === null) throw ValidationError.withField('branch_id', 'Choose the branch this receptionist works at.')
    await assertActiveBranch(app, branchId)
  }
  const users = app.models.users
  if (await users.emailExists(data.email)) {
    throw new ConflictError('An account with this email already exists.', { email: 'An account with this email already exists.' })
  }
  const now = sqlTimestamp(new Date(), app.config.timezone)
  const passwordHash = await hashPassword(data.password)
  const user = await runWrite(
    () =>
      users.create({
        email: data.email,
        password_hash: passwordHash,
        role: data.role,
        full_name: data.full_name,
        phone: data.phone ?? null,
        branch_id: branchId,
        must_change_password: true,
        email_verified_at: now,
        password_changed_at: now,
      }),
    'An account with this email already exists.',
  )
  await record(app, req, 'admin.user_created', 'user', String(user.id), { role: data.role })
  return created(present((await app.models.adminRepository.userById(String(user.id))) ?? user, app))
}

export const update = async (req, app) => {
  const id = uuidParam(req)
  const actor = requireUser(req)
  const repository = app.models.adminRepository
  const target = requireFound(await repository.userById(id), 'User')
  const data = await app.validate(req, {
    full_name: 'sometimes|required|name|min:2|max:120',
    phone: 'sometimes|nullable|phone',
    role: `sometimes|required|in:${ROLES.join(',')}`,
    branch_id: 'sometimes|nullable|uuid',
    is_active: 'sometimes|required|boolean',
    password: 'sometimes|nullable|password',
  })
  const newPassword = data.password ?? null
  delete data.password
  if (newPassword !== null && String(target.id) === String(actor.id)) {
    throw ValidationError.withField('password', 'Change your own password under My account.')
  }

  const targetIsSelf = String(target.id) === String(actor.id)
  const isStaff = STAFF_ROLES.includes(target.role)

  if (data.role !== undefined && data.role !== null && data.role !== target.role) {
    if (!isStaff || !STAFF_ROLES.includes(data.role)) {
      throw ValidationError.withField('role', 'Only staff accounts can change between receptionist, doctor and admin.')
    }
    if (targetIsSelf) throw ValidationError.withField('role', 'You cannot change your own role.')
    await assertNotLastAdmin(app, target, 'role')
  }
  if (data.is_active === false && flag(target.is_active)) {
    if (targetIsSelf) throw ValidationError.withField('is_active', 'You cannot deactivate your own account.')
    await assertNotLastAdmin(app, target, 'is_active')
  }

  const finalRole = data.role ?? target.role
  if (finalRole === 'receptionist') {
    const branchId = Object.hasOwn(data, 'branch_id') ? data.branch_id : (target.branch_id ?? null)
    if (branchId === null || branchId === undefined) throw ValidationError.withField('branch_id', 'Choose the branch this receptionist works at.')
    if (Object.hasOwn(data, 'branch_id')) await assertActiveBranch(app, branchId)
    data.branch_id = branchId
  } else if (STAFF_ROLES.includes(finalRole) || Object.hasOwn(data, 'branch_id')) {
    data.branch_id = null
  }

  const updated = await runWrite(() => app.models.users.update(id, data), 'This change conflicts with an existing record.')
  if (newPassword !== null) {
    await app.models.users.update(id, {
      password_hash: await hashPassword(newPassword),
      password_changed_at: sqlTimestamp(new Date(), app.config.timezone),
      must_change_password: true,
    })
  }
  if (data.is_active === false || newPassword !== null) await app.services.remember.revokeAll(id)
  const fields = [...Object.keys(data), ...(newPassword !== null ? ['password'] : [])]
  await record(app, req, 'admin.user_updated', 'user', id, { fields })
  return ok(present((await repository.userById(id)) ?? updated ?? target, app))
}

export const passwordReset = async (req, app) => {
  const id = uuidParam(req)
  const target = requireFound(await app.models.users.find(id), 'User')
  if (!flag(target.is_active)) throw new ConflictError('Activate this account before sending a password reset.')
  const token = randomBytes(32).toString('hex')
  const minutes = app.config.auth.resetTokenMinutes
  await app.models.passwordResets.issue(id, createHash('sha256').update(token).digest('hex'), minutes, req.ip)
  await app.mail.sendTemplate(String(target.email), String(target.full_name), 'password-reset', {
    name: target.full_name,
    link: `${app.config.frontendUrl}/reset-password?token=${token}`,
    minutes,
  })
  await record(app, req, 'admin.user_password_reset_sent', 'user', id)
  return message(
    app.config.mail.driver === 'log'
      ? 'Email is not switched on, so no link was sent. Use Edit to set a temporary password instead.'
      : 'A password reset link has been sent to the user.',
  )
}
