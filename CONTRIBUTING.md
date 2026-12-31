# Contributing

Bug reports, feature requests and code are welcome. In a bug report, name the affected application, the version or commit, and the steps to reproduce it. Report vulnerabilities [privately](SECURITY.md).

Set up the project with the [development guide](docs/development.md), and the [mobile guide](docs/mobile.md) for native builds. Include tests for the behavior you change, and run the checks of that part:

```sh
make lint test
make setup-mobile check-mobile
make test-integration
```

Use invented data in tests, screenshots and examples. Keep credentials and customer data out of code and reports.

## Contribution licensing

Corebase is licensed under [AGPL-3.0-only](LICENSE) and stays that way. You keep the ownership of your contribution. In addition, you license your own original contribution under Apache-2.0. This lets MOVA.IO d.o.o. and everybody else reuse it, also in commercial and proprietary products. The full text is in the [MOVA.IO Contribution Terms v1.0](CONTRIBUTION_TERMS.md).

- Before a merge, everybody who wrote a part of the pull request [accepts the terms](CONTRIBUTION_TERMS.md#accept-the-terms) in a comment that names the final commit SHA. Later changes need a new acceptance.
- A ticked checkbox or a `Signed-off-by` line (DCO) is not enough.
- Name all third-party material with its source, license and required notices. It is evaluated separately.

There is no other agreement to sign, and no copyright is transferred.
