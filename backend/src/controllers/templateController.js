const templateService = require('../services/templateService');

async function listTemplates(req, res, next) {
  try {
    res.json({ templates: templateService.getTemplates() });
  } catch (err) {
    next(err);
  }
}

async function createBoardFromTemplate(req, res, next) {
  try {
    const io = req.app.get('io');
    const board = await templateService.createBoardFromTemplate(
      req.user.id,
      {
        templateId: req.body.templateId,
        name: req.body.name
      },
      io
    );
    res.status(201).json(board);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listTemplates,
  createBoardFromTemplate
};
