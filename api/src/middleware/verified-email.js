import { AuthenticationError, AuthorizationError } from '../core/errors.js'

export const verifiedEmail = (app) => async (req, next) => {
  if (req.user === null) throw new AuthenticationError()
  if (app?.config.mail.driver === 'log') return next(req)
  if (!req.user.email_verified_at) throw new AuthorizationError('Please verify your email address to use this feature.')
  return next(req)
}
