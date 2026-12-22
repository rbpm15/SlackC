'use strict';

const mongoose = require('mongoose');

const BotMessageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['user', 'bot'],
      required: true,
    },
    text: {
      type: String,
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const BotConversationSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    title: {
      type: String,
      default: 'Nueva conversación',
      trim: true,
    },
    messages: {
      type: [BotMessageSchema],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BotConversation', BotConversationSchema);

