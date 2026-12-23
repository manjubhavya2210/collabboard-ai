const express = require('express');
const router = express.Router();
const templateController = require('../controllers/templateController');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);

router.get('/', templateController.listTemplates);

module.exports = router;
