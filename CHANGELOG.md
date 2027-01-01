# Changelog

## [0.5.2](https://github.com/thedavidweng/opencard-db/compare/v0.5.1...v0.5.2) (2027-01-01)


### Bug Fixes

* **site:** drop accent focus bar and keep copy buttons steady ([#723](https://github.com/thedavidweng/opencard-db/issues/723)) ([39ea22d](https://github.com/thedavidweng/opencard-db/commit/39ea22d4908dea1a6726167647cf20faa2823aff))

## [0.5.1](https://github.com/thedavidweng/opencard-db/compare/v0.5.0...v0.5.1) (2026-12-26)


### Performance

* **scripts:** skip redundant export hashing and parallelize validation ([#717](https://github.com/thedavidweng/opencard-db/issues/717)) ([1460fae](https://github.com/thedavidweng/opencard-db/commit/1460fae47fd8d5dc3e5dc05d50a0022a4aebab30))
* **site:** extract indexed search engine ([#718](https://github.com/thedavidweng/opencard-db/issues/718)) ([29f85f4](https://github.com/thedavidweng/opencard-db/commit/29f85f4f478aa9e16ba03b99ab8d613ca2f06dca))
* **worker:** reduce catalog hot-path allocations ([#715](https://github.com/thedavidweng/opencard-db/issues/715)) ([3e77c7a](https://github.com/thedavidweng/opencard-db/commit/3e77c7af76b8aec9f422405f6a5ca655e2fc803c))

## [0.5.0](https://github.com/thedavidweng/opencard-db/compare/v0.4.5...v0.5.0) (2026-12-20)


### Features

* versioned catalog read-model artifacts + KV bulk upload ([#708](https://github.com/thedavidweng/opencard-db/issues/708)) ([39c5296](https://github.com/thedavidweng/opencard-db/commit/39c5296fcfca605ab01a2ed1c403da67b6c2cc9a))


### Performance

* index coverage matcher candidates ([#709](https://github.com/thedavidweng/opencard-db/issues/709)) ([2424f6e](https://github.com/thedavidweng/opencard-db/commit/2424f6ed4f46ab58e577ad09da57a79e766759fb))
* **worker:** plan catalog queries against sharded artifacts ([#713](https://github.com/thedavidweng/opencard-db/issues/713)) ([24af81d](https://github.com/thedavidweng/opencard-db/commit/24af81d956d2336db749207e1d8759df2906c6b2))

## [0.4.5](https://github.com/thedavidweng/opencard-db/compare/v0.4.4...v0.4.5) (2026-12-09)


### Performance

* **scripts:** parallelize pipeline IO, single-pass export serialization, extract validate-art ([#690](https://github.com/thedavidweng/opencard-db/issues/690)) ([737b267](https://github.com/thedavidweng/opencard-db/commit/737b2671f4b38b744b6fadd9c16ee9193f87e39d))
* **worker:** unify router, isolate TTL catalog cache, compiled search ([#691](https://github.com/thedavidweng/opencard-db/issues/691)) ([d817629](https://github.com/thedavidweng/opencard-db/commit/d817629f610aab3a9671e7cf4dc0dd1c9e7e9236))

## [0.4.4](https://github.com/thedavidweng/opencard-db/compare/v0.4.3...v0.4.4) (2026-12-06)


### Cards

* **update:** us-amex-hilton-honors-surpass ([#686](https://github.com/thedavidweng/opencard-db/issues/686)) ([33bbcaf](https://github.com/thedavidweng/opencard-db/commit/33bbcaf0a265fa3f6fbed76ed35b847c6bf99747))
* **update:** us-robinhood-gold-card ([#644](https://github.com/thedavidweng/opencard-db/issues/644)) ([d6c4230](https://github.com/thedavidweng/opencard-db/commit/d6c42303466619d6a227c49860004a45dfcc6cf3))
* **update:** us-robinhood-gold-card ([#689](https://github.com/thedavidweng/opencard-db/issues/689)) ([76e45ac](https://github.com/thedavidweng/opencard-db/commit/76e45acb4292c859ead3b63c3103ee2675c44f99))
* **update:** us-synchrony-paypal-cashback-mastercard ([#645](https://github.com/thedavidweng/opencard-db/issues/645)) ([c86b3fa](https://github.com/thedavidweng/opencard-db/commit/c86b3fa67b4f2e714eec92971f37878d830601f7))

## [0.4.3](https://github.com/thedavidweng/opencard-db/compare/v0.4.2...v0.4.3) (2026-12-04)


### Cards

* **add:** cn-bank-of-nanjing-amex-dream ([#666](https://github.com/thedavidweng/opencard-db/issues/666)) ([7c77a17](https://github.com/thedavidweng/opencard-db/commit/7c77a17a981132fb628309f630a25169edae8d0b))
* **add:** cn-bank-of-nanjing-unionpay-borderless-platinum ([#660](https://github.com/thedavidweng/opencard-db/issues/660)) ([2e653dc](https://github.com/thedavidweng/opencard-db/commit/2e653dcc7b74252c876a7b60aebaec43552ebd49))
* **add:** cn-cmb-jcb-all-currency ([#664](https://github.com/thedavidweng/opencard-db/issues/664)) ([5b0c285](https://github.com/thedavidweng/opencard-db/commit/5b0c285eeb6b8c2ca4ab837c2c738b1fdf835361))
* **add:** us-banco-popular-avianca-vida-visa ([#659](https://github.com/thedavidweng/opencard-db/issues/659)) ([fea3517](https://github.com/thedavidweng/opencard-db/commit/fea3517f2cfd2afdecb8679c7d9c0e92c25a12ba))
* **add:** us-banco-popular-avianca-vuela-visa ([#657](https://github.com/thedavidweng/opencard-db/issues/657)) ([bc7c4ea](https://github.com/thedavidweng/opencard-db/commit/bc7c4ea2269a1d6aabe8e1c31bd3397626c58906))
* **add:** us-capital-one-discover-it-balance-transfer ([#665](https://github.com/thedavidweng/opencard-db/issues/665)) ([c36fc0d](https://github.com/thedavidweng/opencard-db/commit/c36fc0d3e58835c52b5f6a8246ed911148686c1a))
* **add:** us-penfed-promise-visa ([#658](https://github.com/thedavidweng/opencard-db/issues/658)) ([a3fc25b](https://github.com/thedavidweng/opencard-db/commit/a3fc25b2f9445c52dba32ee22d7ffc63687960d8))
* **update:** cn-cmb-classic-platinum ([#668](https://github.com/thedavidweng/opencard-db/issues/668)) ([88b3ea5](https://github.com/thedavidweng/opencard-db/commit/88b3ea5bb936d925d4178f3fe826ef58a77a2273))
* **update:** us-citi-custom-cash ([#672](https://github.com/thedavidweng/opencard-db/issues/672)) ([23b6489](https://github.com/thedavidweng/opencard-db/commit/23b64897c250d588e3d8a42a9dbe47275b9385d2))
* **update:** us-synchrony-jcpenney-mastercard ([#678](https://github.com/thedavidweng/opencard-db/issues/678)) ([056ff49](https://github.com/thedavidweng/opencard-db/commit/056ff49984da4482d36641139aae3cc23b9459dd))

## [0.4.2](https://github.com/thedavidweng/opencard-db/compare/v0.4.1...v0.4.2) (2026-10-29)


### Bug Fixes

* **release:** stop docs-only merges from opening a catalog release PR ([#622](https://github.com/thedavidweng/opencard-db/issues/622)) ([80608c8](https://github.com/thedavidweng/opencard-db/commit/80608c8d3916f0ad45afc47ace8e1c393bf4f924))

## [0.4.1](https://github.com/thedavidweng/opencard-db/compare/v0.4.0...v0.4.1) (2026-10-26)


### Cards

* **update:** ca-rbc-avion-visa-infinite ([#612](https://github.com/thedavidweng/opencard-db/issues/612)) ([1290dae](https://github.com/thedavidweng/opencard-db/commit/1290dae342c624dafb99e3eee35521b3edbc1f08))
* **update:** ca-rbc-ion-plus-visa ([#602](https://github.com/thedavidweng/opencard-db/issues/602)) ([#611](https://github.com/thedavidweng/opencard-db/issues/611)) ([2055f17](https://github.com/thedavidweng/opencard-db/commit/2055f177886fe92b9024452d1cba89abaa9a01c1))


### Bug Fixes

* **worker:** override undici and zod past dev-tool advisories ([#609](https://github.com/thedavidweng/opencard-db/issues/609)) ([e844b39](https://github.com/thedavidweng/opencard-db/commit/e844b39ae946169709c80be46d5f72ccee044b54))


### Documentation

* point the CDN examples at v0.4.0 and drop the stale card count ([#599](https://github.com/thedavidweng/opencard-db/issues/599)) ([e86a80a](https://github.com/thedavidweng/opencard-db/commit/e86a80a74cdf661484e95c24c72052b2ce7893ef))

## [0.4.0](https://github.com/thedavidweng/opencard-db/compare/v0.3.3...v0.4.0) (2026-10-22)


### Cards

* **add:** us-td-aeroplan-visa-signature ([#513](https://github.com/thedavidweng/opencard-db/issues/513)) ([0fec9da](https://github.com/thedavidweng/opencard-db/commit/0fec9da9acce855d9495057f637d51f153ab3561))


### Features

* **ca:** add TD U.S. Dollar Visa Card ([#582](https://github.com/thedavidweng/opencard-db/issues/582)) ([81773d9](https://github.com/thedavidweng/opencard-db/commit/81773d9a6b700c2f8638af9acaf34a944d6497c4))
* **data:** add 1 Cross River Bank (Current) US card from the Reward Radar lead list ([#557](https://github.com/thedavidweng/opencard-db/issues/557)) ([e16d1a4](https://github.com/thedavidweng/opencard-db/commit/e16d1a4cd4c445453f26fe82fa36aba4df958137))
* **data:** add 1 Discover US card from the Reward Radar lead list ([#527](https://github.com/thedavidweng/opencard-db/issues/527)) ([edf5c56](https://github.com/thedavidweng/opencard-db/commit/edf5c56c326f3f803a2807001436b8ef8399af70))
* **data:** add 1 Elan US card from the Reward Radar lead list ([#539](https://github.com/thedavidweng/opencard-db/issues/539)) ([d3384bc](https://github.com/thedavidweng/opencard-db/commit/d3384bcd2700806d98b81bf445af574ff2907cdc))
* **data:** add 1 Evolve Bank & Trust US card from the Reward Radar lead list ([#556](https://github.com/thedavidweng/opencard-db/issues/556)) ([f87dd24](https://github.com/thedavidweng/opencard-db/commit/f87dd241b5aa112a3c7cb099eb03ce6b994aaceb))
* **data:** add 1 First Tech FCU US card from the Reward Radar lead list ([#552](https://github.com/thedavidweng/opencard-db/issues/552)) ([91d0a9f](https://github.com/thedavidweng/opencard-db/commit/91d0a9f240ae986b36d5ac99c3bbc12a980b2fd3))
* **data:** add 1 Patriot Bank US card from the Reward Radar lead list ([#555](https://github.com/thedavidweng/opencard-db/issues/555)) ([c1d6b0f](https://github.com/thedavidweng/opencard-db/commit/c1d6b0f6d7fa3fcbe61cb78b3d39085ff181d485))
* **data:** add 1 Stanford FCU US card from the Reward Radar lead list ([#558](https://github.com/thedavidweng/opencard-db/issues/558)) ([dce2b76](https://github.com/thedavidweng/opencard-db/commit/dce2b76d98c5b25d6cd8c126305e3676212d960f))
* **data:** add 1 Upgrade US card from the Reward Radar lead list ([#537](https://github.com/thedavidweng/opencard-db/issues/537)) ([889047d](https://github.com/thedavidweng/opencard-db/commit/889047d22bf0acf4ff15191d4fd97a6f6dc645a4))
* **data:** add 1 Wescom US card from the Reward Radar lead list ([#551](https://github.com/thedavidweng/opencard-db/issues/551)) ([0d6191f](https://github.com/thedavidweng/opencard-db/commit/0d6191f8544d2845543901f99193f06819e96723))
* **data:** add 10 Credit One Bank US cards from the Reward Radar lead list ([#538](https://github.com/thedavidweng/opencard-db/issues/538)) ([1c1a05d](https://github.com/thedavidweng/opencard-db/commit/1c1a05dd45795abffe4f3f830832ea1189af8458))
* **data:** add 11 RBC personal Canada cards from the Reward Radar lead list ([#563](https://github.com/thedavidweng/opencard-db/issues/563)) ([34d86c5](https://github.com/thedavidweng/opencard-db/commit/34d86c5a983ab7f651bdf7e5e99bb70e73c89b4a))
* **data:** add 11 TD Canada cards from the Reward Radar lead list ([#562](https://github.com/thedavidweng/opencard-db/issues/562)) ([394b972](https://github.com/thedavidweng/opencard-db/commit/394b97227974da4e7d4ddc4b5aa6a913b50d2a5f))
* **data:** add 11 U.S. Bank US cards from the Reward Radar lead list ([#522](https://github.com/thedavidweng/opencard-db/issues/522)) ([dcef1fa](https://github.com/thedavidweng/opencard-db/commit/dcef1fa75abdc4ed7e1ddeffce8781152cd055fe))
* **data:** add 13 American Express Canada cards from the Reward Radar lead list ([#559](https://github.com/thedavidweng/opencard-db/issues/559)) ([7a953d1](https://github.com/thedavidweng/opencard-db/commit/7a953d157ce2c647ef33ea620080786c554b12f3))
* **data:** add 13 CIBC Canada cards from the Reward Radar lead list ([#569](https://github.com/thedavidweng/opencard-db/issues/569)) ([fd00bf4](https://github.com/thedavidweng/opencard-db/commit/fd00bf4ff76cb7bd8324978b9aa448de2990ba93))
* **data:** add 2 Alliant Credit Union US cards from the Reward Radar lead list ([#547](https://github.com/thedavidweng/opencard-db/issues/547)) ([6dc4c55](https://github.com/thedavidweng/opencard-db/commit/6dc4c55f0a48e239867a9d979e45f9580ae7af99))
* **data:** add 2 BECU US cards from the Reward Radar lead list ([#546](https://github.com/thedavidweng/opencard-db/issues/546)) ([dd3f24d](https://github.com/thedavidweng/opencard-db/commit/dd3f24dd890f9ce26d1e871358bb3fa8a47242c6))
* **data:** add 2 BMO business Canada cards from the Reward Radar lead list ([#567](https://github.com/thedavidweng/opencard-db/issues/567)) ([8815ade](https://github.com/thedavidweng/opencard-db/commit/8815adefeab62da072eff28df2a8ef6f505eabcf))
* **data:** add 2 Brim Financial Canada cards from the Reward Radar lead list ([#573](https://github.com/thedavidweng/opencard-db/issues/573)) ([3d1698a](https://github.com/thedavidweng/opencard-db/commit/3d1698a5867afcb470846317f324875b40b21da8))
* **data:** add 2 Canadian Tire Bank Triangle cards from the Reward Radar lead list ([#578](https://github.com/thedavidweng/opencard-db/issues/578)) ([f9f15e0](https://github.com/thedavidweng/opencard-db/commit/f9f15e0fe5bda6b0640082395dea013d3e349e87))
* **data:** add 2 CFNA Firestone US cards from the Reward Radar lead list ([#545](https://github.com/thedavidweng/opencard-db/issues/545)) ([f4935b7](https://github.com/thedavidweng/opencard-db/commit/f4935b727d56dbd4da4a830c99dc318b70407f89))
* **data:** add 2 Lead Bank US cards from the Reward Radar lead list ([#554](https://github.com/thedavidweng/opencard-db/issues/554)) ([04398d3](https://github.com/thedavidweng/opencard-db/commit/04398d3b96fca6fc305342852f1dac4b0b3cd5be))
* **data:** add 2 Manulife Bank Canada cards from the Reward Radar lead list ([#579](https://github.com/thedavidweng/opencard-db/issues/579)) ([bbbfb00](https://github.com/thedavidweng/opencard-db/commit/bbbfb003547aca604de974e9a2baf836500eaa07))
* **data:** add 2 MBNA Canada cards from the Reward Radar lead list ([#574](https://github.com/thedavidweng/opencard-db/issues/574)) ([5defbc4](https://github.com/thedavidweng/opencard-db/commit/5defbc437f33291875190d5be82497f18e150416))
* **data:** add 2 Merrick Bank Ollo US cards from the Reward Radar lead list ([#531](https://github.com/thedavidweng/opencard-db/issues/531)) ([4c48826](https://github.com/thedavidweng/opencard-db/commit/4c488260d107df53e8f8c69345fe4b63bd1c39b8))
* **data:** add 2 PNC US cards from the Reward Radar lead list ([#526](https://github.com/thedavidweng/opencard-db/issues/526)) ([1075034](https://github.com/thedavidweng/opencard-db/commit/1075034db878df6c496e1e20f36aac4952ab31c3))
* **data:** add 2 Rogers Bank Canada cards from the Reward Radar lead list ([#572](https://github.com/thedavidweng/opencard-db/issues/572)) ([b77a2fc](https://github.com/thedavidweng/opencard-db/commit/b77a2fce17bb1df139507475a995d38a58c55ae9))
* **data:** add 2 SoFi US cards from the Reward Radar lead list ([#536](https://github.com/thedavidweng/opencard-db/issues/536)) ([d47712e](https://github.com/thedavidweng/opencard-db/commit/d47712ee8b5bd1013dda1cd30424abf1d98c3e5a))
* **data:** add 2 Wealthsimple Canada credit cards from the Reward Radar lead list ([#580](https://github.com/thedavidweng/opencard-db/issues/580)) ([64a7217](https://github.com/thedavidweng/opencard-db/commit/64a72174ede641fdfe88f6580c98d1f702fb7b25))
* **data:** add 20 Synchrony US cards from the Reward Radar lead list ([#521](https://github.com/thedavidweng/opencard-db/issues/521)) ([671c086](https://github.com/thedavidweng/opencard-db/commit/671c086f7e66560ce5888c0e1e0d2ad7388599ae))
* **data:** add 3 American Express US cards from the Reward Radar lead list ([#524](https://github.com/thedavidweng/opencard-db/issues/524)) ([4bfd7d0](https://github.com/thedavidweng/opencard-db/commit/4bfd7d0b9bab779d493cf1166824567de8e0c3e5))
* **data:** add 3 AOD FCU US cards from the Reward Radar lead list ([#550](https://github.com/thedavidweng/opencard-db/issues/550)) ([b890f05](https://github.com/thedavidweng/opencard-db/commit/b890f05a02b8ca862bb3bda3a14598c978b7cc69))
* **data:** add 3 Bank of America US cards from the Reward Radar lead list ([#525](https://github.com/thedavidweng/opencard-db/issues/525)) ([2d0734c](https://github.com/thedavidweng/opencard-db/commit/2d0734cdfc93fc5844b7a14a64d12be565c9023f))
* **data:** add 3 Coastal Community Bank US cards from the Reward Radar lead list ([#553](https://github.com/thedavidweng/opencard-db/issues/553)) ([eaa3d1a](https://github.com/thedavidweng/opencard-db/commit/eaa3d1ac868799b1b2cd36c8310123dbeb4ab1c5))
* **data:** add 3 Fifth Third US cards from the Reward Radar lead list ([#532](https://github.com/thedavidweng/opencard-db/issues/532)) ([464029b](https://github.com/thedavidweng/opencard-db/commit/464029b06811599d84706753bc8657e59e3f202a))
* **data:** add 3 First Electronic Bank US cards from the Reward Radar lead list ([#544](https://github.com/thedavidweng/opencard-db/issues/544)) ([3c908d7](https://github.com/thedavidweng/opencard-db/commit/3c908d7e670f91fbec1fc1d49212c37be77695fb))
* **data:** add 3 opensky secured Visa cards ([#586](https://github.com/thedavidweng/opencard-db/issues/586)) ([0950ad2](https://github.com/thedavidweng/opencard-db/commit/0950ad2c1e03aef838982bebdd094c0411d91d60))
* **data:** add 3 TD Bank US cards from the Reward Radar lead list ([#528](https://github.com/thedavidweng/opencard-db/issues/528)) ([60bbd1c](https://github.com/thedavidweng/opencard-db/commit/60bbd1c88c7124a1b0814b98f462fb387a3f828a))
* **data:** add 4 Capital One Canada cards from the Reward Radar lead list ([#568](https://github.com/thedavidweng/opencard-db/issues/568)) ([76d4266](https://github.com/thedavidweng/opencard-db/commit/76d4266f48ae7e92d0d8aafbac66f790a2b07828))
* **data:** add 4 Citizens US cards from the Reward Radar lead list ([#533](https://github.com/thedavidweng/opencard-db/issues/533)) ([446786e](https://github.com/thedavidweng/opencard-db/commit/446786ec7d5016d25b4659ea9228fc7cac8e5c93))
* **data:** add 4 First Bank & Trust (Imprint) US cards from the Reward Radar lead list ([#543](https://github.com/thedavidweng/opencard-db/issues/543)) ([c0eb19c](https://github.com/thedavidweng/opencard-db/commit/c0eb19c8d1d7ccccf55c6ad9ee927431659d13b8))
* **data:** add 4 FNBO US cards from the Reward Radar lead list ([#535](https://github.com/thedavidweng/opencard-db/issues/535)) ([96f7aa1](https://github.com/thedavidweng/opencard-db/commit/96f7aa1673e25d8cf5455a14332d1b066a254954))
* **data:** add 4 Harvard FCU US cards from the Reward Radar lead list ([#548](https://github.com/thedavidweng/opencard-db/issues/548)) ([8896b8e](https://github.com/thedavidweng/opencard-db/commit/8896b8ef292309f9d44311841880e30cc80f9339))
* **data:** add 4 ICBC USA cards from the Reward Radar lead list ([#542](https://github.com/thedavidweng/opencard-db/issues/542)) ([8915aa8](https://github.com/thedavidweng/opencard-db/commit/8915aa8dc5ca004bf41882dbe980153ebd93cf95))
* **data:** add 4 Neo Financial Canada cards from the Reward Radar lead list ([#565](https://github.com/thedavidweng/opencard-db/issues/565)) ([1a531d1](https://github.com/thedavidweng/opencard-db/commit/1a531d17236b87055d961538885ce4d11c113b2b))
* **data:** add 4 PC Financial Canada cards from the Reward Radar lead list ([#570](https://github.com/thedavidweng/opencard-db/issues/570)) ([219a8e8](https://github.com/thedavidweng/opencard-db/commit/219a8e80fde74a06c12963bf668d168a325949bb))
* **data:** add 4 Truist US cards from the Reward Radar lead list ([#530](https://github.com/thedavidweng/opencard-db/issues/530)) ([a9468b0](https://github.com/thedavidweng/opencard-db/commit/a9468b02f685586c2b9136b0f0f86e05e72b57b3))
* **data:** add 4 Vancity enviro Visa Canada cards from the Reward Radar lead list ([#571](https://github.com/thedavidweng/opencard-db/issues/571)) ([2947e52](https://github.com/thedavidweng/opencard-db/commit/2947e52905b9864a804ae63c0f602a66af9ddb8c))
* **data:** add 5 Affinity FCU US cards from the Reward Radar lead list ([#549](https://github.com/thedavidweng/opencard-db/issues/549)) ([ee1d5e5](https://github.com/thedavidweng/opencard-db/commit/ee1d5e5879837bf845d5e1cb16709ee9649870c0))
* **data:** add 5 UBS US cards from the Reward Radar lead list ([#541](https://github.com/thedavidweng/opencard-db/issues/541)) ([a223729](https://github.com/thedavidweng/opencard-db/commit/a2237292bb10cbe669a7e9de9f7831d22581f061))
* **data:** add 5 USAA credit cards ([#585](https://github.com/thedavidweng/opencard-db/issues/585)) ([2ecd89d](https://github.com/thedavidweng/opencard-db/commit/2ecd89d4acac6f574596bc8bfe890ed610b014e2))
* **data:** add 6 Barclays US cards from the Reward Radar lead list ([#519](https://github.com/thedavidweng/opencard-db/issues/519)) ([568e08f](https://github.com/thedavidweng/opencard-db/commit/568e08fa7d3504bbd2137cd835ac6a6194dbd301))
* **data:** add 6 BMO US cards from the Reward Radar lead list ([#534](https://github.com/thedavidweng/opencard-db/issues/534)) ([e0e300e](https://github.com/thedavidweng/opencard-db/commit/e0e300e01a51474059f8ba6161874e1917ee335c))
* **data:** add 6 Capital One US cards from the Reward Radar lead list ([#518](https://github.com/thedavidweng/opencard-db/issues/518)) ([683a136](https://github.com/thedavidweng/opencard-db/commit/683a13672758e75462c8bf86ecc109514763f29a))
* **data:** add 6 Chase US cards from the Reward Radar lead list ([#516](https://github.com/thedavidweng/opencard-db/issues/516)) ([57e9cc9](https://github.com/thedavidweng/opencard-db/commit/57e9cc907149e2883de3c0d16ad5bbe9f69e74f6))
* **data:** add 6 RBC business Canada cards from the Reward Radar lead list ([#566](https://github.com/thedavidweng/opencard-db/issues/566)) ([245eb77](https://github.com/thedavidweng/opencard-db/commit/245eb77317637b64a018908e1d88f6c9421bb24b))
* **data:** add 8 BMO personal Canada cards from the Reward Radar lead list ([#564](https://github.com/thedavidweng/opencard-db/issues/564)) ([2560417](https://github.com/thedavidweng/opencard-db/commit/25604177fe2c4bd0fa3a7ac5389ddde8ec5960c4))
* **data:** add 8 Citi US cards from the Reward Radar lead list ([#517](https://github.com/thedavidweng/opencard-db/issues/517)) ([cace37b](https://github.com/thedavidweng/opencard-db/commit/cace37bf4a68bffd0b87fb2483f9968def048cf5))
* **data:** add 9 Navy Federal US cards from the Reward Radar lead list ([#523](https://github.com/thedavidweng/opencard-db/issues/523)) ([42120c6](https://github.com/thedavidweng/opencard-db/commit/42120c607c3e819053865ff402613b4745b869c1))
* **data:** add 9 Scotiabank Canada cards from the Reward Radar lead list ([#560](https://github.com/thedavidweng/opencard-db/issues/560)) ([ab9babe](https://github.com/thedavidweng/opencard-db/commit/ab9babe6deb4044e21b377974a9f1d686a924fe4))
* **data:** add Bread Financial US cards from the Reward Radar lead list ([#540](https://github.com/thedavidweng/opencard-db/issues/540)) ([78e1b76](https://github.com/thedavidweng/opencard-db/commit/78e1b7603d9d5f0d0a1377d05cd730ab2ba32dc1))
* **data:** add Brim Air France KLM card and correct Amex Cobalt fee ([#591](https://github.com/thedavidweng/opencard-db/issues/591)) ([a2217dc](https://github.com/thedavidweng/opencard-db/commit/a2217dc40f3b22c8e0d25579099916330b42655c))
* **data:** add discontinued USAA Rewards Visa Signature ([#592](https://github.com/thedavidweng/opencard-db/issues/592)) ([8ba8522](https://github.com/thedavidweng/opencard-db/commit/8ba85223e925a001a381986eca0b06c26b8ee76d))
* **data:** add JAL USA Card ([#590](https://github.com/thedavidweng/opencard-db/issues/590)) ([94c1387](https://github.com/thedavidweng/opencard-db/commit/94c138746b45449c748e81777777b59cf0901756))
* **data:** add National Bank World Elite Mastercard (CA) ([#576](https://github.com/thedavidweng/opencard-db/issues/576)) ([fb95b0f](https://github.com/thedavidweng/opencard-db/commit/fb95b0f4c0e13479e50edc03c1d44dad02297a51))
* **data:** add Regions Cash Rewards and SoFi Smart Card ([#588](https://github.com/thedavidweng/opencard-db/issues/588)) ([0ccb7bd](https://github.com/thedavidweng/opencard-db/commit/0ccb7bd4d14a31358ddfc7cefca4703ba022767f))
* **data:** add Simplii Financial Cash Back Visa (CA) ([#577](https://github.com/thedavidweng/opencard-db/issues/577)) ([710e652](https://github.com/thedavidweng/opencard-db/commit/710e652308dec53a7abc5738b64ba106ab89ee9e))
* **data:** add Ulta Beauty Rewards cards and B&H Payboo ([#587](https://github.com/thedavidweng/opencard-db/issues/587)) ([d4eced9](https://github.com/thedavidweng/opencard-db/commit/d4eced988cd3074c277c7879c878798de8efb518))
* **data:** add USAA Eagle Adapt and Eagle Ascend cards ([#594](https://github.com/thedavidweng/opencard-db/issues/594)) ([3245d44](https://github.com/thedavidweng/opencard-db/commit/3245d4422b9fd316b7ac5964193db9c8cedc3f08))
* **site:** open search results in a card details dialog ([#598](https://github.com/thedavidweng/opencard-db/issues/598)) ([9042b7a](https://github.com/thedavidweng/opencard-db/commit/9042b7a16f80a061cb9eeb5b7b55ab5f8e103ba9))
* **site:** redesign the social share image and complete its meta tags ([#512](https://github.com/thedavidweng/opencard-db/issues/512)) ([6d8ed7e](https://github.com/thedavidweng/opencard-db/commit/6d8ed7edc7d037bb82dbaec4202b927190942831))
* **site:** redesign the website around live card search ([#511](https://github.com/thedavidweng/opencard-db/issues/511)) ([ed46024](https://github.com/thedavidweng/opencard-db/commit/ed46024bde853874b3365222b4895464b21c99de))
* **us:** add OnePay Builder Card ([#584](https://github.com/thedavidweng/opencard-db/issues/584)) ([2ec581c](https://github.com/thedavidweng/opencard-db/commit/2ec581c66441db414a2c6c1aa9f606f68bb1939e))


### Bug Fixes

* **ca:** record Amex Cobalt fee as 155.88 a year ([#581](https://github.com/thedavidweng/opencard-db/issues/581)) ([69fc458](https://github.com/thedavidweng/opencard-db/commit/69fc458f5b9b79e1874307f2b00ee641e7f597c3))
* **ci:** verify jsDelivr [@main](https://github.com/main) serves current exports after purge ([#510](https://github.com/thedavidweng/opencard-db/issues/510)) ([e192b95](https://github.com/thedavidweng/opencard-db/commit/e192b954dede8621265d07cad6febca108660031))
* **exports:** derive image.url for repo-hosted art and purge jsDelivr [@main](https://github.com/main) on deploy ([#507](https://github.com/thedavidweng/opencard-db/issues/507)) ([b1ad714](https://github.com/thedavidweng/opencard-db/commit/b1ad714c940421ce09542d98925a76b69dc17671))
* **search:** match query words by prefix and accept common tier abbreviations ([#596](https://github.com/thedavidweng/opencard-db/issues/596)) ([395fde9](https://github.com/thedavidweng/opencard-db/commit/395fde9cd0d49bac0483ee2da4502f0d452dcf09))

## [0.3.3](https://github.com/thedavidweng/opencard-db/compare/v0.3.2...v0.3.3) (2026-10-22)


### Cards

* **add:** us-us-bank-altitude-reserve ([#495](https://github.com/thedavidweng/opencard-db/issues/495)) ([d0a4f39](https://github.com/thedavidweng/opencard-db/commit/d0a4f3970dae0c1b1baeb377e55552dc2022aeff))
* **add:** us-us-bank-flexperks-travel-rewards ([#496](https://github.com/thedavidweng/opencard-db/issues/496)) ([90d94f0](https://github.com/thedavidweng/opencard-db/commit/90d94f07d5aeebff4ac9072b325faa0cf6f1cbb1))


### Bug Fixes

* **data:** add archived official art for Capital One Spark Miles cards ([#491](https://github.com/thedavidweng/opencard-db/issues/491)) ([5ef8cea](https://github.com/thedavidweng/opencard-db/commit/5ef8cea78e9c095fb83728d7faa1597982ed356f))
* **data:** add archived official art for Club Carlson Visa Signature cards ([#493](https://github.com/thedavidweng/opencard-db/issues/493)) ([2e330b3](https://github.com/thedavidweng/opencard-db/commit/2e330b338cd53e143190dc74d40ab6abaa1fe92b))
* **data:** add archived official art for HSBC Premier World Elite and TD Ameritrade cards ([#494](https://github.com/thedavidweng/opencard-db/issues/494)) ([a8f1e1a](https://github.com/thedavidweng/opencard-db/commit/a8f1e1a4ca85428c9d60e0af0bc72f14c270eb39))
* **data:** add archived official art for six legacy Wells Fargo cards ([#489](https://github.com/thedavidweng/opencard-db/issues/489)) ([ab8e612](https://github.com/thedavidweng/opencard-db/commit/ab8e612da37bd1064b60489e9583b08d9fbd3014))
* **data:** add archived official art for two legacy Chase United cards ([#492](https://github.com/thedavidweng/opencard-db/issues/492)) ([c5276ac](https://github.com/thedavidweng/opencard-db/commit/c5276acb5d8062321c7d3be3366469df79471f54))
* **data:** add official art for five active US cards ([#486](https://github.com/thedavidweng/opencard-db/issues/486)) ([dcb876e](https://github.com/thedavidweng/opencard-db/commit/dcb876e475ac22aa7c357b26771212957d580be1))
* **data:** add official Barclays art for Aviator Red and Uber Visa ([#490](https://github.com/thedavidweng/opencard-db/issues/490)) ([1812fe3](https://github.com/thedavidweng/opencard-db/commit/1812fe3a5e95cc8eaaff97205e926ccf8624dec8))
* **data:** correct Club Carlson Platinum Rewards Visa annual fee ([#499](https://github.com/thedavidweng/opencard-db/issues/499)) ([dad2dad](https://github.com/thedavidweng/opencard-db/commit/dad2dada856fb5532e0e601ab18d21f2d0f93bde))
* **data:** correct IHG Select network, Club Carlson fees and Free Spirit status ([#497](https://github.com/thedavidweng/opencard-db/issues/497)) ([09a6cd1](https://github.com/thedavidweng/opencard-db/commit/09a6cd1541b1b2cd44b27c22f7e1ba346cdbbd64))
* **data:** mark SPG Business, Business Gold Rewards and Plenti discontinued ([#504](https://github.com/thedavidweng/opencard-db/issues/504)) ([5374136](https://github.com/thedavidweng/opencard-db/commit/53741367b9d9d978ef983407ac8c1711684691b2))
* **data:** Premier Dining World Elite tier and art; ANA, Free Spirit and Best Western notes ([#505](https://github.com/thedavidweng/opencard-db/issues/505)) ([25944f1](https://github.com/thedavidweng/opencard-db/commit/25944f155041bd6e3dac6296f1c99ed0cb5e2db9))

## [0.3.2](https://github.com/thedavidweng/opencard-db/compare/v0.3.1...v0.3.2) (2026-10-22)


### Cards

* **add:** us-column-bilt-obsidian ([#482](https://github.com/thedavidweng/opencard-db/issues/482)) ([c19e6a2](https://github.com/thedavidweng/opencard-db/commit/c19e6a2c8527764b0cadb03bc5a005989e1c9e9c))
* **add:** us-column-bilt-palladium ([#483](https://github.com/thedavidweng/opencard-db/issues/483)) ([fbf6d9e](https://github.com/thedavidweng/opencard-db/commit/fbf6d9ebd21cd09cd4537f1f32f5165905975ec6))
* **add:** us-discover-it-miles ([#458](https://github.com/thedavidweng/opencard-db/issues/458)) ([58b7f74](https://github.com/thedavidweng/opencard-db/commit/58b7f74151f3ed527b88927c0fc305abd990df2d))
* **update:** us-column-bilt-blue ([#484](https://github.com/thedavidweng/opencard-db/issues/484)) ([858fc20](https://github.com/thedavidweng/opencard-db/commit/858fc20d2e4829adebc269fff27bac929ba7a7df))
* **update:** us-td-ameritrade-client-rewards ([#454](https://github.com/thedavidweng/opencard-db/issues/454)) ([5208e89](https://github.com/thedavidweng/opencard-db/commit/5208e89b55000437d960c09b5f7b2553c30f37f0))
* **update:** us-td-cash ([#456](https://github.com/thedavidweng/opencard-db/issues/456)) ([d3b1d36](https://github.com/thedavidweng/opencard-db/commit/d3b1d36f93df0d27a907dcc3ec7966472503db22))
* **update:** us-us-bank-skypass-blue ([#457](https://github.com/thedavidweng/opencard-db/issues/457)) ([76fb309](https://github.com/thedavidweng/opencard-db/commit/76fb3096b80e03e4d5a232be868f3a2538e94c06))
* **update:** us-us-bank-skypass-visa-secured ([#455](https://github.com/thedavidweng/opencard-db/issues/455)) ([004fd39](https://github.com/thedavidweng/opencard-db/commit/004fd39bad77f6450a489de060b104ffb44acbe7))
* **update:** us-wells-fargo-bilt ([#485](https://github.com/thedavidweng/opencard-db/issues/485)) ([2e62edd](https://github.com/thedavidweng/opencard-db/commit/2e62edd38416f96652dea5e545a5cc960453aab8))
* **update:** us-wells-fargo-reflect ([#453](https://github.com/thedavidweng/opencard-db/issues/453)) ([7a33ff4](https://github.com/thedavidweng/opencard-db/commit/7a33ff4899a10e129f05540c4e8a246ccc126b52))
* **update:** verify Citi Executive World Legend against official terms ([#464](https://github.com/thedavidweng/opencard-db/issues/464)) ([bcbab67](https://github.com/thedavidweng/opencard-db/commit/bcbab67fb645709b5a76f21656c5be9b1afed149))


### Bug Fixes

* **card:** cite supported Citi Premier rebrand evidence ([#466](https://github.com/thedavidweng/opencard-db/issues/466)) ([51b9a15](https://github.com/thedavidweng/opencard-db/commit/51b9a15f25ac3e9a80a981ef490c4afd5df8f785))
* **card:** match Spark Cash artwork to official product ([#467](https://github.com/thedavidweng/opencard-db/issues/467)) ([4d6bc31](https://github.com/thedavidweng/opencard-db/commit/4d6bc31388fc52cea952bf3f800f802912eb797e))
* **cards:** associate four official product images ([#474](https://github.com/thedavidweng/opencard-db/issues/474)) ([eeb8a57](https://github.com/thedavidweng/opencard-db/commit/eeb8a5711419363e6ddb8bb37715cb9bea6587a3))
* **cards:** link exact Bank of America co-brand artwork ([#475](https://github.com/thedavidweng/opencard-db/issues/475)) ([d6268b7](https://github.com/thedavidweng/opencard-db/commit/d6268b7dac6895919e4cbfc2ee37c40bf3365c14))
* **data:** add official card art URLs for 6 cards missing images ([#449](https://github.com/thedavidweng/opencard-db/issues/449)) ([0f2192e](https://github.com/thedavidweng/opencard-db/commit/0f2192e73974b26a9940b21302568227deee8d19))
* **data:** add three verified official card images ([#478](https://github.com/thedavidweng/opencard-db/issues/478)) ([c84ad8c](https://github.com/thedavidweng/opencard-db/commit/c84ad8cf9d1039eea76fb101a758ef826379eba3))
* **data:** add verified official One Key artwork ([#473](https://github.com/thedavidweng/opencard-db/issues/473)) ([f3106a0](https://github.com/thedavidweng/opencard-db/commit/f3106a04f62cde6c8f02cbcd79ce293e58cacdc2))
* **data:** audit Amazon and Lowes legacy Amex provenance ([#481](https://github.com/thedavidweng/opencard-db/issues/481)) ([486bfa1](https://github.com/thedavidweng/opencard-db/commit/486bfa1d62f7a1e3d933b1f02b8a6afef33e726f))
* **data:** bound nine historical claims and retain five archived card images ([#476](https://github.com/thedavidweng/opencard-db/issues/476)) ([bf7ee45](https://github.com/thedavidweng/opencard-db/commit/bf7ee45e5f4f081d1ae2da695d3382baf03b00a8))
* **data:** bound seven historical lifecycle claims to official evidence ([#471](https://github.com/thedavidweng/opencard-db/issues/471)) ([e7980b4](https://github.com/thedavidweng/opencard-db/commit/e7980b4691f33549ac0611a770355d44466326d2))
* **data:** bound Virgin America lifecycle claims to issuer evidence ([#470](https://github.com/thedavidweng/opencard-db/issues/470)) ([40508f5](https://github.com/thedavidweng/opencard-db/commit/40508f52dcee81481bdaad9f44579c41a513c42c))
* **data:** cite official Spark Miles rebrand announcement ([#465](https://github.com/thedavidweng/opencard-db/issues/465)) ([95c1be6](https://github.com/thedavidweng/opencard-db/commit/95c1be6177cef2092cbdba220d93724709e2d090))
* **data:** distinguish Plenti loyalty and card lifecycle ([#461](https://github.com/thedavidweng/opencard-db/issues/461)) ([617d066](https://github.com/thedavidweng/opencard-db/commit/617d066f662c693a5346ffd6199f3797c9dd1f06))
* **data:** distinguish proven Alaska rebrand from unknown lineage ([#468](https://github.com/thedavidweng/opencard-db/issues/468)) ([c4e2798](https://github.com/thedavidweng/opencard-db/commit/c4e27983537beb45d7876a12a507623a47e3c41c))
* **data:** document Frontier Business official identity limits ([#479](https://github.com/thedavidweng/opencard-db/issues/479)) ([77da8fb](https://github.com/thedavidweng/opencard-db/commit/77da8fba0bbb78749d6b8a1d911d46c1ce6e5661))
* **data:** mark unproven Plum lifecycle unknown ([#460](https://github.com/thedavidweng/opencard-db/issues/460)) ([a4decdd](https://github.com/thedavidweng/opencard-db/commit/a4decddbff959098cfed8152f6feecaaae229ec8))
* **data:** remove fourteen unsupported historical lifecycle claims ([#477](https://github.com/thedavidweng/opencard-db/issues/477)) ([3af0cdd](https://github.com/thedavidweng/opencard-db/commit/3af0cdd3ad817e568245e6d00b099d44815c57b2))
* **data:** remove misattributed card-face URLs ([#417](https://github.com/thedavidweng/opencard-db/issues/417)) ([9178b89](https://github.com/thedavidweng/opencard-db/commit/9178b89bc6eb1de176da9af91095befe348c2e76))
* **data:** remove unsupported SimplyCash withdrawal date ([#459](https://github.com/thedavidweng/opencard-db/issues/459)) ([131fb24](https://github.com/thedavidweng/opencard-db/commit/131fb24c1906016488bbe1a2ead4ffd0cd22a364))
* **data:** remove unsupported SKYPASS Classic availability and fee ([#462](https://github.com/thedavidweng/opencard-db/issues/462)) ([2ca66f6](https://github.com/thedavidweng/opencard-db/commit/2ca66f642db8e86b469eb2bdb3c527e7417a452c))
* **data:** restore Discover artwork from matching official pages ([#469](https://github.com/thedavidweng/opencard-db/issues/469)) ([c3788cb](https://github.com/thedavidweng/opencard-db/commit/c3788cb5a79f259eeb77ebc8dc1995218403141f))
* **data:** restore Schwab official product provenance ([#480](https://github.com/thedavidweng/opencard-db/issues/480)) ([8f40631](https://github.com/thedavidweng/opencard-db/commit/8f406310d17eacc0ba9506c77f1b45f3e0babe57))
* **data:** verify Crystal pricing against September agreement ([#472](https://github.com/thedavidweng/opencard-db/issues/472)) ([cec2959](https://github.com/thedavidweng/opencard-db/commit/cec2959f04e779146be8cd2c64d3e88702d0cac4))
* **release:** match root-only manifest release component ([#452](https://github.com/thedavidweng/opencard-db/issues/452)) ([910cf71](https://github.com/thedavidweng/opencard-db/commit/910cf71fc777f4f7756817b45d737b88586867a6))


### Documentation

* **agents:** refactor guidance with progressive disclosure ([#448](https://github.com/thedavidweng/opencard-db/issues/448)) ([dcb2e34](https://github.com/thedavidweng/opencard-db/commit/dcb2e34dab5d002db434f88de0e548ca47097a10))

## [0.3.1](https://github.com/thedavidweng/opencard-db/compare/v0.3.0...v0.3.1) (2026-07-28)


### Cards

* **add:** us-amex-business-gold-rewards ([#388](https://github.com/thedavidweng/opencard-db/issues/388)) ([7b43e72](https://github.com/thedavidweng/opencard-db/commit/7b43e723b900ceb64480f547743084fce86d65ac))
* **add:** us-amex-mercedes-benz ([#345](https://github.com/thedavidweng/opencard-db/issues/345)) ([f869e95](https://github.com/thedavidweng/opencard-db/commit/f869e95f793bfa4042e672b935b471de6d7457bb))
* **add:** us-amex-mercedes-benz-platinum ([#344](https://github.com/thedavidweng/opencard-db/issues/344)) ([af8e393](https://github.com/thedavidweng/opencard-db/commit/af8e393853349338b19d2f720455e1a34bef1ce3))
* **add:** us-amex-plenti ([#346](https://github.com/thedavidweng/opencard-db/issues/346)) ([d6a601f](https://github.com/thedavidweng/opencard-db/commit/d6a601f8a7d29f48e823e440e20c4c5882eb4968))
* **add:** us-amex-plum ([#347](https://github.com/thedavidweng/opencard-db/issues/347)) ([e20fee1](https://github.com/thedavidweng/opencard-db/commit/e20fee1ba896dc96e3f46068327f708b19a35497))
* **add:** us-amex-premier-rewards-gold ([#348](https://github.com/thedavidweng/opencard-db/issues/348)) ([07be71c](https://github.com/thedavidweng/opencard-db/commit/07be71c483179400429a66e4854b34e2306bc9e7))
* **add:** us-amex-simplycash-plus-business ([#349](https://github.com/thedavidweng/opencard-db/issues/349)) ([78ec400](https://github.com/thedavidweng/opencard-db/commit/78ec400db62c8e55a7d7da2682f7c49ab4af1507))
* **add:** us-amex-starwood-preferred-guest-business ([#350](https://github.com/thedavidweng/opencard-db/issues/350)) ([f282fb1](https://github.com/thedavidweng/opencard-db/commit/f282fb10cd9487bd9ec41964107a49a5d64fce64))
* **add:** us-bank-of-america-alaska-airlines-business ([#351](https://github.com/thedavidweng/opencard-db/issues/351)) ([fac1ec6](https://github.com/thedavidweng/opencard-db/commit/fac1ec60a5c84aa10724847eb7410123b68b80f8))
* **add:** us-bank-of-america-alaska-airlines-visa-platinum-plus ([#352](https://github.com/thedavidweng/opencard-db/issues/352)) ([0037a31](https://github.com/thedavidweng/opencard-db/commit/0037a31ab53aee5249d6164fa582707f4f8aa0fc))
* **add:** us-bank-of-america-alaska-airlines-visa-signature ([#353](https://github.com/thedavidweng/opencard-db/issues/353)) ([d5f3dc7](https://github.com/thedavidweng/opencard-db/commit/d5f3dc70c25b4771c2bad83a48ecc09fa40ca21d))
* **add:** us-bank-of-america-allways-rewards ([#389](https://github.com/thedavidweng/opencard-db/issues/389)) ([7f1b35e](https://github.com/thedavidweng/opencard-db/commit/7f1b35e63670706c343b31255811fe07057d48d0))
* **add:** us-bank-of-america-norwegian-cruise-line ([#390](https://github.com/thedavidweng/opencard-db/issues/390)) ([cdc2647](https://github.com/thedavidweng/opencard-db/commit/cdc26474c05216321203bcd880451da7b89f2bad))
* **add:** us-barclays-arrival ([#355](https://github.com/thedavidweng/opencard-db/issues/355)) ([9a31133](https://github.com/thedavidweng/opencard-db/commit/9a31133d1ae671c7b8f1f929b85af65bb4dd99b0))
* **add:** us-barclays-arrival-plus ([#354](https://github.com/thedavidweng/opencard-db/issues/354)) ([a7af207](https://github.com/thedavidweng/opencard-db/commit/a7af207efe2bc1a961a3270131387a8bd667e842))
* **add:** us-barclays-cashforward ([#356](https://github.com/thedavidweng/opencard-db/issues/356)) ([a5d08d9](https://github.com/thedavidweng/opencard-db/commit/a5d08d9d2e2f13d3a3020a6dc71afc7ed476c03e))
* **add:** us-barclays-diamond-resorts-international ([#357](https://github.com/thedavidweng/opencard-db/issues/357)) ([f0867d6](https://github.com/thedavidweng/opencard-db/commit/f0867d610b062f478c34b36af0a1a42722a221f6))
* **add:** us-barclays-frontier-business ([#358](https://github.com/thedavidweng/opencard-db/issues/358)) ([5e184e4](https://github.com/thedavidweng/opencard-db/commit/5e184e471770317828fd69643511d640a88e9dab))
* **add:** us-barclays-holland-america-line-rewards-visa ([#391](https://github.com/thedavidweng/opencard-db/issues/391)) ([10d14d9](https://github.com/thedavidweng/opencard-db/commit/10d14d93a53bf0568be8e8f3e68524659f9454a8))
* **add:** us-barclays-priceline-vip-rewards-visa ([#392](https://github.com/thedavidweng/opencard-db/issues/392)) ([a8e0fbe](https://github.com/thedavidweng/opencard-db/commit/a8e0fbe9c866e52d3bc68f6d0c86dc92899c7859))
* **add:** us-barclays-princess-rewards-visa ([#393](https://github.com/thedavidweng/opencard-db/issues/393)) ([df2de24](https://github.com/thedavidweng/opencard-db/commit/df2de24f7c823832d0e733ea4560012689fc8f45))
* **add:** us-barclays-rci-elite-rewards-world-mastercard ([#394](https://github.com/thedavidweng/opencard-db/issues/394)) ([23e2882](https://github.com/thedavidweng/opencard-db/commit/23e2882100e3f6eb650b6ac60eecd2f2e97fdc76))
* **add:** us-barclays-uber-visa ([#359](https://github.com/thedavidweng/opencard-db/issues/359)) ([4701f7d](https://github.com/thedavidweng/opencard-db/commit/4701f7dc82887e7006c497683ca99c6e4888be80))
* **add:** us-capital-one-premier-dining-rewards ([#360](https://github.com/thedavidweng/opencard-db/issues/360)) ([1c49287](https://github.com/thedavidweng/opencard-db/commit/1c49287d1ab321d2dbadcf0337c9e3462992ebcf))
* **add:** us-capital-one-spark-cash ([#395](https://github.com/thedavidweng/opencard-db/issues/395)) ([66bec80](https://github.com/thedavidweng/opencard-db/commit/66bec8042b42bd409aa76fb677c875731a6b45d1))
* **add:** us-capital-one-spark-miles-for-business ([#361](https://github.com/thedavidweng/opencard-db/issues/361)) ([b0e01cf](https://github.com/thedavidweng/opencard-db/commit/b0e01cf3705c6a20bc1b6b675a5d01f03196750c))
* **add:** us-capital-one-spark-miles-select-for-business ([#362](https://github.com/thedavidweng/opencard-db/issues/362)) ([31fb314](https://github.com/thedavidweng/opencard-db/commit/31fb3148bc086b679c606e0bbc18471885cb4bed))
* **add:** us-chase-fairmont ([#363](https://github.com/thedavidweng/opencard-db/issues/363)) ([f2b6300](https://github.com/thedavidweng/opencard-db/commit/f2b6300e96bbae05adc7d4d18c6e31507cad8acb))
* **add:** us-chase-ihg-rewards-club-select ([#364](https://github.com/thedavidweng/opencard-db/issues/364)) ([20e8bed](https://github.com/thedavidweng/opencard-db/commit/20e8bed8d15998ca6d1de03ebb553ab191aed7e6))
* **add:** us-chase-ink-plus-business ([#365](https://github.com/thedavidweng/opencard-db/issues/365)) ([f5fd2aa](https://github.com/thedavidweng/opencard-db/commit/f5fd2aa912848105e7c828c4cd121819cac0a397))
* **add:** us-chase-ritz-carlton-rewards ([#366](https://github.com/thedavidweng/opencard-db/issues/366)) ([c750ab2](https://github.com/thedavidweng/opencard-db/commit/c750ab22a77569e9936a3c30ba5f173af4337aa1))
* **add:** us-chase-united-mileageplus-explorer-business ([#367](https://github.com/thedavidweng/opencard-db/issues/367)) ([1a0511e](https://github.com/thedavidweng/opencard-db/commit/1a0511e8166f950c0edf4b5c3051dad049d026ce))
* **add:** us-chase-united-travelbank ([#368](https://github.com/thedavidweng/opencard-db/issues/368)) ([ed98823](https://github.com/thedavidweng/opencard-db/commit/ed98823f9b15d9f3f6d3e39410bff3b715b92a59))
* **add:** us-citi-thankyou-premier ([#369](https://github.com/thedavidweng/opencard-db/issues/369)) ([4e094aa](https://github.com/thedavidweng/opencard-db/commit/4e094aa51d507f64576403f29a6de84508330b08))
* **add:** us-city-national-bank-crystal-visa-infinite ([#396](https://github.com/thedavidweng/opencard-db/issues/396)) ([b493c5b](https://github.com/thedavidweng/opencard-db/commit/b493c5b5bf2b6a144eff8c596c287c4fa2269095))
* **add:** us-city-national-bank-visa-crystal-commercial ([#397](https://github.com/thedavidweng/opencard-db/issues/397)) ([2860c0a](https://github.com/thedavidweng/opencard-db/commit/2860c0a987bd9180f81acf1ff98d8f10deba2676))
* **add:** us-comenity-nfl-extra-points ([#398](https://github.com/thedavidweng/opencard-db/issues/398)) ([3ec69f2](https://github.com/thedavidweng/opencard-db/commit/3ec69f2d679091bb7c1d795bb50a88d1f02b27d4))
* **add:** us-comenity-playstation-visa ([#399](https://github.com/thedavidweng/opencard-db/issues/399)) ([77ad94e](https://github.com/thedavidweng/opencard-db/commit/77ad94eae578df163b87ba9eaba230d24a4a1a99))
* **add:** us-comenity-virgin-america-premium-visa-signature ([#370](https://github.com/thedavidweng/opencard-db/issues/370)) ([7671da6](https://github.com/thedavidweng/opencard-db/commit/7671da6d51062ba97126163aaf886d21b6221533))
* **add:** us-comenity-virgin-america-visa-signature ([#371](https://github.com/thedavidweng/opencard-db/issues/371)) ([cda730a](https://github.com/thedavidweng/opencard-db/commit/cda730a9f2bbd12bc6b96f0753962c80dba8425c))
* **add:** us-hsbc-elite ([#400](https://github.com/thedavidweng/opencard-db/issues/400)) ([dbbeee4](https://github.com/thedavidweng/opencard-db/commit/dbbeee4c9910ebb10163d43b28bf1945c4a6cfbb))
* **add:** us-hsbc-premier-world ([#401](https://github.com/thedavidweng/opencard-db/issues/401)) ([8c8dfff](https://github.com/thedavidweng/opencard-db/commit/8c8dfffe92c0b44bf63ae1a2bdedde634db02400))
* **add:** us-hsbc-premier-world-elite ([#372](https://github.com/thedavidweng/opencard-db/issues/372)) ([c7f431e](https://github.com/thedavidweng/opencard-db/commit/c7f431eb8b8a9e518689aa3ac811eb0555bcb82f))
* **add:** us-penfed-gold-visa ([#402](https://github.com/thedavidweng/opencard-db/issues/402)) ([20afd78](https://github.com/thedavidweng/opencard-db/commit/20afd7855461d74d78115c713a6b62dc94cfd5b6))
* **add:** us-penfed-premium-travel-rewards ([#373](https://github.com/thedavidweng/opencard-db/issues/373)) ([6cce6c5](https://github.com/thedavidweng/opencard-db/commit/6cce6c54e1c6c223fe512a5d4af75deae6db68af))
* **add:** us-synchrony-sun-country-visa-signature ([#403](https://github.com/thedavidweng/opencard-db/issues/403)) ([8534012](https://github.com/thedavidweng/opencard-db/commit/8534012e00fb58bf05b189809d198768644d732f))
* **add:** us-td-ameritrade-client-rewards ([#374](https://github.com/thedavidweng/opencard-db/issues/374)) ([ec3f1d7](https://github.com/thedavidweng/opencard-db/commit/ec3f1d7067f024b3f18e68e00a569f58a0562cb9))
* **add:** us-td-business-solutions ([#404](https://github.com/thedavidweng/opencard-db/issues/404)) ([98afc35](https://github.com/thedavidweng/opencard-db/commit/98afc35e20017274f2de282b759321cdd8c3edfd))
* **add:** us-td-cash ([#405](https://github.com/thedavidweng/opencard-db/issues/405)) ([9e7d2dd](https://github.com/thedavidweng/opencard-db/commit/9e7d2dd899d16995c309677cd5027db40fea5cef))
* **add:** us-td-first-class ([#406](https://github.com/thedavidweng/opencard-db/issues/406)) ([bc28672](https://github.com/thedavidweng/opencard-db/commit/bc28672d18834f21b11267dcd21278a7a8f072d8))
* **add:** us-us-bank-cash-plus ([#407](https://github.com/thedavidweng/opencard-db/issues/407)) ([707c4e1](https://github.com/thedavidweng/opencard-db/commit/707c4e1f0c1ac5df96faff5d8cc285697c8854cd))
* **add:** us-us-bank-club-carlson-business-rewards-visa ([#375](https://github.com/thedavidweng/opencard-db/issues/375)) ([c25518c](https://github.com/thedavidweng/opencard-db/commit/c25518c81bde9957501f6b28682de01eef190a49))
* **add:** us-us-bank-club-carlson-platinum-rewards-visa ([#376](https://github.com/thedavidweng/opencard-db/issues/376)) ([456f616](https://github.com/thedavidweng/opencard-db/commit/456f616033d4107f79e8a4cfb4a014ac22a1d319))
* **add:** us-us-bank-club-carlson-premier-visa-signature ([#377](https://github.com/thedavidweng/opencard-db/issues/377)) ([aa41333](https://github.com/thedavidweng/opencard-db/commit/aa413333b4f1f4d3a51d5a711d743910723cc96d))
* **add:** us-us-bank-club-carlson-rewards-visa ([#379](https://github.com/thedavidweng/opencard-db/issues/379)) ([14493b5](https://github.com/thedavidweng/opencard-db/commit/14493b598bc09fb9f7564c8ecd7b781e0986bfbf))
* **add:** us-us-bank-club-carlson-rewards-visa-signature ([#378](https://github.com/thedavidweng/opencard-db/issues/378)) ([5cd3649](https://github.com/thedavidweng/opencard-db/commit/5cd36492a46e6ae4c8e7e73d2c4b563e8dccd758))
* **add:** us-us-bank-skypass-visa-classic ([#408](https://github.com/thedavidweng/opencard-db/issues/408)) ([195a802](https://github.com/thedavidweng/opencard-db/commit/195a8024086698be408f971d6ad6952bc8efd24e))
* **add:** us-us-bank-skypass-visa-secured ([#409](https://github.com/thedavidweng/opencard-db/issues/409)) ([c770d67](https://github.com/thedavidweng/opencard-db/commit/c770d67da8f20fe7e6f618bd3b837769383e31f1))
* **add:** us-wells-fargo-business-platinum ([#380](https://github.com/thedavidweng/opencard-db/issues/380)) ([90be03b](https://github.com/thedavidweng/opencard-db/commit/90be03b425ff9e7002f99aa78c9406d7c597d335))
* **add:** us-wells-fargo-cash-back-college ([#381](https://github.com/thedavidweng/opencard-db/issues/381)) ([75e242e](https://github.com/thedavidweng/opencard-db/commit/75e242e43490cc41bdc3cd319170ba96b071cf9a))
* **add:** us-wells-fargo-cash-wise ([#382](https://github.com/thedavidweng/opencard-db/issues/382)) ([da46d2b](https://github.com/thedavidweng/opencard-db/commit/da46d2bfa0214ebadf093526b3db8f87b4f07ab4))
* **add:** us-wells-fargo-propel ([#385](https://github.com/thedavidweng/opencard-db/issues/385)) ([23fec6e](https://github.com/thedavidweng/opencard-db/commit/23fec6e72d50006903550bf3f7fea298218aa170))
* **add:** us-wells-fargo-propel-365 ([#383](https://github.com/thedavidweng/opencard-db/issues/383)) ([8ac5947](https://github.com/thedavidweng/opencard-db/commit/8ac59477e7a83c4434b83a2c8fab23906f880523))
* **add:** us-wells-fargo-propel-world ([#384](https://github.com/thedavidweng/opencard-db/issues/384)) ([77d1763](https://github.com/thedavidweng/opencard-db/commit/77d1763de420ce8d33b007e1bc0ee8ab440e8a09))
* **add:** us-wells-fargo-rewards ([#386](https://github.com/thedavidweng/opencard-db/issues/386)) ([f2137f0](https://github.com/thedavidweng/opencard-db/commit/f2137f0152295e2f657329b93105b3fccfe7cbb2))
* **add:** us-wells-fargo-visa-signature ([#387](https://github.com/thedavidweng/opencard-db/issues/387)) ([fb56512](https://github.com/thedavidweng/opencard-db/commit/fb56512716df83473b1bce66f17272f5c2f72f81))

## [0.3.0](https://github.com/thedavidweng/opencard-db/compare/v0.2.0...v0.3.0) (2026-07-25)


### Cards

* **add:** us-amex-platinum-morgan-stanley ([#322](https://github.com/thedavidweng/opencard-db/issues/322)) ([eb3a604](https://github.com/thedavidweng/opencard-db/commit/eb3a60404f854e84610920177044f416d15dc6dc))
* **add:** us-chase-world-of-hyatt-business ([#323](https://github.com/thedavidweng/opencard-db/issues/323)) ([02e09ca](https://github.com/thedavidweng/opencard-db/commit/02e09cac405fb05acfabaf60e44263e5f19394a2))
* **add:** us-column-bilt-blue ([#324](https://github.com/thedavidweng/opencard-db/issues/324)) ([92aeba5](https://github.com/thedavidweng/opencard-db/commit/92aeba51485e0427e16078e9d35fef3e09dd6e75))
* **add:** us-first-cardless-qatar-signature ([#320](https://github.com/thedavidweng/opencard-db/issues/320)) ([e3d79cc](https://github.com/thedavidweng/opencard-db/commit/e3d79cc0042b893eeaace5a3ebf1367486058742))
* **add:** us-first-latam-airlines-standard ([#321](https://github.com/thedavidweng/opencard-db/issues/321)) ([fa10040](https://github.com/thedavidweng/opencard-db/commit/fa1004063e38961be5b4a403389644714df12102))
* **add:** us-penfed-platinum-rewards ([#325](https://github.com/thedavidweng/opencard-db/issues/325)) ([138e5fe](https://github.com/thedavidweng/opencard-db/commit/138e5fe52c99a503af1966d8c306b654c496079e))


### Features

* **ci:** card-art SHA verification chain + archive-on-replace ([#330](https://github.com/thedavidweng/opencard-db/issues/330)) ([cc1b1ef](https://github.com/thedavidweng/opencard-db/commit/cc1b1efb16b52837baba25f6934e74c0d52e3470))
* **ci:** proactive Internet Archive preservation of card sources ([#328](https://github.com/thedavidweng/opencard-db/issues/328)) ([7bc4a2a](https://github.com/thedavidweng/opencard-db/commit/7bc4a2abbe307e6bef3afd9a1f1e4df27f7e27de))
* **exports:** art_grade per card + graduation counts in meta ([#329](https://github.com/thedavidweng/opencard-db/issues/329)) ([87228b2](https://github.com/thedavidweng/opencard-db/commit/87228b28ec6d66d090948dd5287691c9ac1929e7))
* **opencard-export:** graduation tiers via SHA lineage; provenance emission ([#331](https://github.com/thedavidweng/opencard-db/issues/331)) ([0edbeda](https://github.com/thedavidweng/opencard-db/commit/0edbeda9fd411587a513db7cbfe2609b4384c99c))
* **opencard-export:** restrained gh-style table output ([#335](https://github.com/thedavidweng/opencard-db/issues/335)) ([501fbd7](https://github.com/thedavidweng/opencard-db/commit/501fbd712a93bb56ffcccf300370120d480bf7e8))
* **opencard-export:** tokscale-style English-only UX; hide non-payment passes ([#318](https://github.com/thedavidweng/opencard-db/issues/318)) ([7bb08a6](https://github.com/thedavidweng/opencard-db/commit/7bb08a6e214f16c485693b54f82614196d9463ac))
* **schema:** art provenance/history, source tiers, discontinued-cards policy ([#327](https://github.com/thedavidweng/opencard-db/issues/327)) ([e9633d5](https://github.com/thedavidweng/opencard-db/commit/e9633d5b728a754105536e2cfadf9c6620d018dd))
* **tools:** runtime coverage checker vs public card lists (reference-only) ([#319](https://github.com/thedavidweng/opencard-db/issues/319)) ([34c1233](https://github.com/thedavidweng/opencard-db/commit/34c12338225061a76dd97ea596cbab9a9f024d7d))
* **trust:** issuer-domain provenance lint, update diff flags, reviewer docs ([#326](https://github.com/thedavidweng/opencard-db/issues/326)) ([5b17ea1](https://github.com/thedavidweng/opencard-db/commit/5b17ea1d9257bc572fb83ed8658ef290d17a4cd1))


### Bug Fixes

* **art-chain:** repoint local_path from removed source raster to the webp ([#332](https://github.com/thedavidweng/opencard-db/issues/332)) ([17e4b2e](https://github.com/thedavidweng/opencard-db/commit/17e4b2ec6ac65bb4f05e6166b7dcb5619c39492c))


### Documentation

* **readme:** describe exports freshness accurately ([#337](https://github.com/thedavidweng/opencard-db/issues/337)) ([93f7f0f](https://github.com/thedavidweng/opencard-db/commit/93f7f0f571ba9db8c3660a38591401ec2e7a8f96))
* **readme:** rewrite in plain style; feat(site): GitHub Pages landing page ([94e0f8d](https://github.com/thedavidweng/opencard-db/commit/94e0f8d50d758869f1f66f0ac64d323c5b869ad1))
