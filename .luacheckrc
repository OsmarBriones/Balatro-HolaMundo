std = "luajit"
max_line_length = 120
-- SMODS callbacks have fixed signatures (self, card, context, info_queue).
ignore = { "212/self", "212/info_queue", "212/context", "212/card" }
exclude_files = { "external/**", ".paws/**", "dist/**" }
read_globals = {
  "SMODS", "G", "love", "Card", "Game", "UIBox", "DynaText",
  "localize", "pseudorandom", "pseudoseed", "ease_dollars", "card_eval_status_text",
  "sendDebugMessage", "sendInfoMessage", "sendWarnMessage", "sendErrorMessage",
}
files["tests/**"] = { std = "+busted", globals = { "SMODS", "G", "DynaText", "UIBox", "sendDebugMessage", "sendInfoMessage", "sendErrorMessage" } }
