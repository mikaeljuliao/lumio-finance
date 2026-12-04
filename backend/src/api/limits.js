const express = require('express');
const { requireAuth } = require('./middlewares');
const {
  findAllLimits,
  setLimit,
  removeLimit,
} = require('../services/limit.service');

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const limits = await findAllLimits(req.userId);
    res.json(limits);
  } catch (err) {
    console.error('[API] Error finding limits:', err);
    res.status(500).json({ error: 'Erro ao buscar limites' });
  }
});

router.post('/', requireAuth, async (req, res) => {
  try {
    const { categoria, valor } = req.body;
    if (typeof categoria !== 'string' || !categoria.trim()) {
      return res.status(400).json({ error: 'Category is required.' });
    }
    const numericAmount = Number(valor);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ error: 'Limit amount must be greater than zero.' });
    }
    const limit = await setLimit(req.userId, categoria, numericAmount);
    res.json(limit);
  } catch (err) {
    console.error('[API] Error setting limit:', err);
    res.status(500).json({ error: 'Failed to set limit.' });
  }
});

router.delete('/:categoria', requireAuth, async (req, res) => {
  try {
    const { categoria } = req.params;
    const result = await removeLimit(req.userId, categoria);
    if (result && result.count === 0) {
      return res.status(404).json({ error: 'Limit not found.' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('[API] Error removing limit:', err);
    res.status(500).json({ error: 'Failed to remove limit.' });
  }
});

module.exports = router;
