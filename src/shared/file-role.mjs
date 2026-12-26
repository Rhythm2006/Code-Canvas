export const script = /\.(?:[cm]?[jt]sx?|py|rb|java|php|go|rs|cpp|cxx|cc|c|vue|svelte)$/i
const testPath = /(^|\/)(?:__tests?__|__mocks__|__fixtures__|tests?|specs?|e2e|fixtures?|mocks?|cypress|[^/]+-tests?)(?:\/|$)|(^|[./_-])(test|spec)\.|(^|\/)test[-_]/i
const tools = /(^|\/)(?:scripts?|tools?|bin|benchmarks?|bench|examples?|samples?|demos?|sandbox|playgrounds?|\.changeset|\.eslint|[^/]+-(?:playground|debug|explorer)|\.github|\.husky|\.vscode|\.storybook)(\/|$)|\.stories\./i
const config = /(^|\/)(?:[^/]*\.(?:config|conf)\.|\.\w+rc|gulpfile\.|gruntfile\.|vitest\.workspace\.)/i
const docs = /(^|\/)(docs?|documentation|changelogs)\/|\.(md|mdx|markdown|txt)$/i

export function fileRole(id, declared = false) {
  if (testPath.test(id)) return 'Tests'
  if (docs.test(id)) return 'Documentation'
  if (!declared && tools.test(id)) return 'Tools & examples'
  if (config.test(id) || /\.d\.[cm]?ts$/i.test(id)) return 'Configuration & data'
  if (script.test(id) || /\.(?:s?css|html?|hpp|h|sql)$/i.test(id)) return 'Source'
  return 'Configuration & data'
}
