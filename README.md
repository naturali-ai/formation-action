<p align="center">
  <img src="./.github/readme-banner.jpg" alt="naturali formation-action: plan on the pull request, deploy on merge" width="100%">
</p>

# formation-action

A GitHub Action that plans and deploys a
[naturali formation](https://naturali.ai/docs/modules/formations).

- **On a pull request**, `mode: plan` writes what the change would create,
  update and delete to the job summary. It applies nothing.
- **On the default branch**, `mode: deploy` applies the template. It refuses to
  delete resources unless you allow it.

## Usage

```yaml
name: naturali

on:
  pull_request:
    paths: [naturali/**]
  push:
    branches: [main]
    paths: [naturali/**]

permissions:
  contents: read

concurrency:
  group: naturali-${{ github.ref }}
  cancel-in-progress: false

jobs:
  formation:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: naturali-ai/formation-action@v1
        with:
          mode: ${{ github.event_name == 'pull_request' && 'plan' || 'deploy' }}
          name: my-app
          template: naturali/formation.yaml
        env:
          NATURALI_TOKEN: ${{ secrets.NATURALI_TOKEN }}
          NATURALI_PROJECT_ID: proj_V1StGXR8Z5jdHi6B
```

`NATURALI_TOKEN` is a naturali API key, best restricted to the project.

It is one step, so it goes before or after the job that deploys your app,
whichever your app needs. It runs on Linux and macOS runners.

## Which formation

`name` is the formation's name in the project. The first deploy creates the
formation and the next ones update it, so there is no id to look up.

> [!WARNING]
> Changing `name` creates a second formation and leaves the first one running.

For a formation that already exists, `formation-id: form_…` in place of `name`
rules that out: a wrong id fails.

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `mode` | required | `plan` or `deploy` |
| `name` | one of the two | The formation's name; a deploy creates it when none holds the name |
| `formation-id` | one of the two | The existing formation to plan or deploy |
| `template` | required | Path of the template, from the workspace root |
| `parameters` | none | One `Parameter=ENVIRONMENT_VARIABLE` per line |
| `allow-deletes` | `false` | Lets a deploy delete the resources the template no longer declares |
| `wait-minutes` | `10` | How long to wait for another deploy of the same formation to end |
| `cli-version` | pinned | The exact `@naturali/cli` version to run |

## Outputs

| Output | Description |
| --- | --- |
| `has-changes` | `true` when the plan creates, updates or deletes anything |
| `formation-id` | The deployed formation's id |
| `outputs` | The formation's outputs after a deploy, as JSON |

## Parameters

Name the environment variable that holds each value, never the value:

```yaml
with:
  parameters: |
    BotToken=BOT_TOKEN
    ClientSecret=CLIENT_SECRET
env:
  BOT_TOKEN: ${{ secrets.BOT_TOKEN }}
  CLIENT_SECRET: ${{ secrets.CLIENT_SECRET }}
```

A variable that is unset or empty is left out, so the template's `default` or
`use_previous_value` applies. The log names each one left out.

## Deletes

Removing a resource from the template deletes it, with its data. A deploy whose
plan deletes anything fails before applying; review the plan, then set
`allow-deletes: true` for that deploy. A resource with
`deletion_policy: retain` leaves the formation and stays alive, but the plan
lists it as a delete, so it needs `allow-deletes` too.

## Security

A template can read any file and environment variable of the step. Run the
action on `pull_request`, never on `pull_request_target`, and give the step
only the secrets it needs. A pull request from a fork has no secrets, so its
plan fails.

The plan shows the path of each changed property, never its value.
