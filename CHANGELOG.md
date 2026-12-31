# Changelog

## [0.4.0](https://github.com/Soleone/usage/compare/v0.3.6...v0.4.0) (2026-12-31)

### Features

* show all providers at the bottom of the tooltip ([160c4ef](https://github.com/Soleone/usage/commit/160c4ef62f47d44078dca0fc106a54a4eacee3cb))

### Bug Fixes

* **desktop:** installer asks for admin permission or another folder ([ddd6cd1](https://github.com/Soleone/usage/commit/ddd6cd13b8abd79aa010e183d20cfd3486424ef0))
* **preview:** load the browser preview without a Tauri window ([fcda3ce](https://github.com/Soleone/usage/commit/fcda3ce5df8331804005d866045d711f1293a0e9))

## [0.3.6](https://github.com/Soleone/usage/compare/v0.3.5...v0.3.6) (2026-12-25)

### Bug Fixes

* renew expired Claude Code logins automatically ([efec829](https://github.com/Soleone/usage/commit/efec829649328ea85e2e3ccdccf010802dc5672b))

## [0.3.5](https://github.com/Soleone/usage/compare/v0.3.4...v0.3.5) (2026-12-23)

### Bug Fixes

* show tooltip on stuck tray hover and force topmost raise ([e95a51a](https://github.com/Soleone/usage/commit/e95a51aba29590bcf27324002823e7ac9284340a))

## [0.3.4](https://github.com/Soleone/usage/compare/v0.3.3...v0.3.4) (2026-12-21)

### Bug Fixes

* stop the console window flash when polling agy usage ([810cf3a](https://github.com/Soleone/usage/commit/810cf3a4d74833f10bb16b41c19c1c7bc7c3e08d))

## [0.3.3](https://github.com/Soleone/usage/compare/v0.3.2...v0.3.3) (2026-12-21)

### Bug Fixes

* keep tooltip open when left-clicking to cycle providers ([c70da4a](https://github.com/Soleone/usage/commit/c70da4aa9536d21889014f57c5c3bf11543f0c56))

## [0.3.2](https://github.com/Soleone/usage/compare/v0.3.1...v0.3.2) (2026-12-21)

### Bug Fixes

* check common install paths when agy is not on PATH ([cddb954](https://github.com/Soleone/usage/commit/cddb95419f4d9239e99d5b2315eb4e426ade6760))

## [0.3.1](https://github.com/Soleone/usage/compare/v0.3.0...v0.3.1) (2026-12-21)

### Features

* add Google / Antigravity usage via agy CLI ([2bb5578](https://github.com/Soleone/usage/commit/2bb55786e870501ae87fdd6e25edbd46847ec7f3))

## [0.3.0](https://github.com/Soleone/usage/compare/v0.2.1...v0.3.0) (2026-12-20)

### ⚠ BREAKING CHANGES

* the portable ZIP is gone; install the setup exe once by hand.

### Features

* port the Windows app from Electron to Tauri ([6e404ee](https://github.com/Soleone/usage/commit/6e404ee00871c9bb0cc5527885b5df8af16459b0))

### Bug Fixes

* drop the Origin header so Anthropic accepts the usage request ([3159afc](https://github.com/Soleone/usage/commit/3159afc5676053ab708186524eba8ac38c73faa4))

## [0.2.1](https://github.com/Soleone/usage/compare/v0.2.0...v0.2.1) (2026-12-17)

### Bug Fixes

* back off on Retry-After 0 and stop showing outdated quota in the tray ([bc413d6](https://github.com/Soleone/usage/commit/bc413d6afcf18d5fdf9251ab34e6f4bf5806b4bc))

## [0.2.0](https://github.com/Soleone/usage/compare/v0.1.4...v0.2.0) (2026-12-15)

### Bug Fixes

* raise the tray tooltip above other windows on hover ([a246f64](https://github.com/Soleone/usage/commit/a246f646bf106527ceeca33ada3ca7c9141493b8))

## [0.1.4](https://github.com/Soleone/usage/compare/v0.1.3...v0.1.4) (2026-12-14)

### Features

* rework tray tooltip into 5h and 7d sections ([2ea2d75](https://github.com/Soleone/usage/commit/2ea2d752f4320ad311262e644b00c54a5251594f))

## [0.1.3](https://github.com/Soleone/usage/compare/v0.1.2...v0.1.3) (2026-12-08)

### Features

* add update check to Windows tray menu ([c71cb80](https://github.com/Soleone/usage/commit/c71cb8082940140e13536a4172b836a2918c2e1c))
