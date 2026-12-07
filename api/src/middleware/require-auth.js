import { AuthenticationError, AuthorizationError } from '../core/errors.js'

export const requireAuth = () => async (req, next) => {
  if (req.user === null) {
    throw new AuthenticationError(
      req.sessionExpired ? 'Your session expired due to inactivity. Please sign in again.' : 'Please sign in to continue.',
    )
  }
  if (req.user.must_change_password && !String(req.path).includes('/auth/')) {
    throw new AuthorizationError('Change your temporary password under My account to continue.')
  }
  return next(req)
}
