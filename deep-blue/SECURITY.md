# Security

DEEP BLUE is a fully client-side simulation. It ships no backend, no analytics and no third-party tracking.

- Experiments are stored in your browser's IndexedDB and can be exported as JSON/CSV at any time.
- No network requests are made after the static assets load, apart from optional external images embedded in the GitHub README.
- The simulation worker only accepts its own typed message protocol; imported experiment files are not executed as code.

If you find a security or privacy issue, please open a private report through GitHub's security advisory feature on [Avdh512/deep-blue](https://github.com/Avdh512/one-neuron/security).
