# Pod

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 20.3.19.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Feed loading

Episodes are read from the podcast's feed directly. Feeds the browser may not read
(no CORS headers, or plain `http`) are looked up in the [Podcast Index](https://podcastindex.org)
through a Netlify function, `netlify/functions/podcast-index.mjs`, served at `/api/episodes`
and `/api/podcast`.

The function needs two environment variables, `PODCASTINDEX_KEY` and `PODCASTINDEX_SECRET`.
Set them for the site in the Netlify UI. For local work, put them in a `.env` file (ignored by
git) and start the app with the Netlify CLI, which serves the app and the function together:

```bash
npx netlify dev
```

Under plain `ng serve` the function is not there, so only feeds that allow cross-origin reads load.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Karma](https://karma-runner.github.io) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
