const ROLE_HIERARCHY = {
  player: 0,
  vip: 1,
  helper: 2,
  moderator: 3,
  admin: 4,
  owner: 5
};

const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Não autenticado.' });
    }

    const userLevel = ROLE_HIERARCHY[req.user.role] ?? 0;
    const minRequired = Math.min(...roles.map(r => ROLE_HIERARCHY[r] ?? 99));

    if (userLevel < minRequired) {
      return res.status(403).json({ error: 'Você não tem permissão para esta ação.' });
    }

    next();
  };
};

const isStaff = requireRole('helper', 'moderator', 'admin', 'owner');
const isAdmin = requireRole('admin', 'owner');
const isOwner = requireRole('owner');
const isMod = requireRole('moderator', 'admin', 'owner');

module.exports = { requireRole, isStaff, isAdmin, isOwner, isMod, ROLE_HIERARCHY };
