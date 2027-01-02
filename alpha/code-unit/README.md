# Isolated synthetic code-unit conversion

This experiment records the upstream bstrToUi8 baseline for typed string inputs only. It validates the low byte of each valid UTF-16 code unit, not a public string-to-array facade or device behavior. No library or other artifact is uploaded. The intentionally incorrect RED placeholder must fail before correction. Public API acceptance remains partial.
