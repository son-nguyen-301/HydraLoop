// Builds the GitHub Project (v2) board and keeps its fields in line with the plan.
// Projects have only a GraphQL API, and GITHUB_TOKEN cannot use it for a
// user's projects, so this needs PLANNING_TOKEN (classic: repo + project).

const COLORS = ['GRAY', 'BLUE', 'GREEN', 'YELLOW', 'ORANGE', 'RED', 'PINK', 'PURPLE']

const STATUS_HELP = {
  Backlog: 'Planned, not in the current sprint yet',
  Ready: 'In the current sprint and ready to start',
  'In progress': 'Someone or a run is working on it',
  'In review': 'A PR is open and in review',
  Done: 'Merged and closed',
}
const STATUS_COLOR = { Backlog: 'GRAY', Ready: 'BLUE', 'In progress': 'YELLOW', 'In review': 'PURPLE', Done: 'GREEN' }

export async function syncProject(gh, repo, plan, issues, log) {
  log('\nProject board')
  const [owner, name] = repo.split('/')
  const want = plan.project.title

  const q = await gh.graphql(
    `query($owner:String!,$name:String!){
      repository(owner:$owner,name:$name){ id owner{ id __typename } }
    }`,
    { owner, name },
  )
  const repoId = q.repository.id
  const ownerId = q.repository.owner.id
  const ownerKind = q.repository.owner.__typename === 'Organization' ? 'organization' : 'user'

  const list = await gh.graphql(
    `query($owner:String!){ ${ownerKind}(login:$owner){ projectsV2(first:100){ nodes{ id number title url } } } }`,
    { owner },
  )
  let project = list[ownerKind].projectsV2.nodes.find((p) => p.title === want)
  if (!project) {
    const r = await gh.graphql(
      `mutation($o:ID!,$t:String!,$r:ID!){ createProjectV2(input:{ownerId:$o,title:$t,repositoryId:$r}){ projectV2{ id number title url } } }`,
      { o: ownerId, t: want, r: repoId },
    )
    project = r.createProjectV2.projectV2
    log(`  + project ${project.url}`)
  } else {
    await gh
      .graphql(`mutation($p:ID!,$r:ID!){ linkProjectV2ToRepository(input:{projectId:$p,repositoryId:$r}){ clientMutationId } }`, {
        p: project.id,
        r: repoId,
      })
      .catch(() => {})
    log(`  = project ${project.url}`)
  }
  if (gh.dryRun) return

  await gh
    .graphql(
      `mutation($p:ID!,$d:String!,$s:String!){ updateProjectV2(input:{projectId:$p,shortDescription:$s,readme:$d}){ projectV2{ id } } }`,
      {
        p: project.id,
        s: 'HydraLoop plan: epics, stories, tasks, sprints and releases',
        d: readme(plan, repo),
      },
    )
    .catch((e) => log(`  could not set the project readme: ${e.message}`))

  // Fields
  const fields = await getFields(gh, project.id)
  const statusNames = plan.project.statuses
  const status = fields.get('Status')
  if (status && status.options.map((o) => o.name).join('|') !== statusNames.join('|')) {
    try {
      await gh.graphql(
        `mutation($f:ID!,$o:[ProjectV2SingleSelectFieldOptionInput!]!){ updateProjectV2Field(input:{fieldId:$f,singleSelectOptions:$o}){ projectV2Field{ ... on ProjectV2SingleSelectField{ id } } } }`,
        { f: status.id, o: statusNames.map((n) => ({ name: n, color: STATUS_COLOR[n] || 'GRAY', description: STATUS_HELP[n] || n })) },
      )
      log(`  ~ Status columns: ${statusNames.join(', ')}`)
    } catch (e) {
      log(`  could not change the Status columns (${e.message}). Set them by hand: ${statusNames.join(', ')}`)
    }
  }
  const select = async (fname, options) => {
    if (fields.has(fname)) return
    await gh.graphql(
      `mutation($p:ID!,$n:String!,$o:[ProjectV2SingleSelectFieldOptionInput!]!){ createProjectV2Field(input:{projectId:$p,dataType:SINGLE_SELECT,name:$n,singleSelectOptions:$o}){ projectV2Field{ ... on ProjectV2SingleSelectField{ id } } } }`,
      { p: project.id, n: fname, o: options.map(([n, d], i) => ({ name: n, description: d, color: COLORS[(i + 1) % COLORS.length] })) },
    )
    log(`  + field ${fname}`)
  }
  await select('Level', [
    ['Epic', 'A large body of work'],
    ['Story', 'A user story'],
    ['Task', 'One piece of work'],
  ])
  await select('Priority', [
    ['P0', 'Do first'],
    ['P1', 'High'],
    ['P2', 'Normal'],
    ['P3', 'Low'],
  ])
  await select('Release', [...plan.releases.values()].map((r) => [r.version, r.name]))
  if (!fields.has('Points')) {
    await gh.graphql(
      `mutation($p:ID!){ createProjectV2Field(input:{projectId:$p,dataType:NUMBER,name:"Points"}){ projectV2Field{ ... on ProjectV2Field{ id } } } }`,
      { p: project.id },
    )
    log('  + field Points')
  }
  const f = await getFields(gh, project.id)
  const opt = (fname, oname) => f.get(fname)?.options.find((o) => o.name === oname)?.id

  // Items
  const items = await getItems(gh, project.id)
  const today = new Date().toISOString().slice(0, 10)
  const current = [...plan.sprints.values()].find((s) => String(s.end).slice(0, 10) >= today)?.number
  let added = 0
  for (const it of plan.items) {
    const issue = issues.get(it.id)
    if (!issue?.node_id) continue
    let item = items.get(issue.node_id)
    if (!item) {
      item = await addItem(gh, project.id, issue.node_id)
      added++
    }
    const sets = []
    const setSelect = (fname, oname) => {
      const o = opt(fname, oname)
      if (o && item.values[fname] !== oname) sets.push([f.get(fname).id, `{singleSelectOptionId:"${o}"}`])
    }
    setSelect('Level', it.kind[0].toUpperCase() + it.kind.slice(1))
    setSelect('Priority', it.priority)
    setSelect('Release', it.release)
    if (!item.values.Status) {
      const st = issue.state === 'closed' ? 'Done' : it.kind !== 'epic' && it.sprint === current ? 'Ready' : 'Backlog'
      setSelect('Status', st)
    }
    if (it.kind === 'task' && f.get('Points') && item.values.Points !== it.points) {
      sets.push([f.get('Points').id, `{number:${Number(it.points)}}`])
    }
    if (!sets.length) continue
    const m = sets
      .map(
        ([fid, val], i) =>
          `m${i}: updateProjectV2ItemFieldValue(input:{projectId:"${project.id}",itemId:"${item.id}",fieldId:"${fid}",value:${val}}){ clientMutationId }`,
      )
      .join('\n')
    await gh.graphql(`mutation{ ${m} }`)
  }
  log(`  ${added} items added, ${plan.items.length} items in the plan`)
  log(`  Board: ${project.url}`)
  log('  Views cannot be made through the API. Open the project and add a Board view grouped by Status (see planning/README.md).')
}

// Add an issue to the project. GitHub can add the item but still answer
// with a temporary error; the retry then gets "Content already exists in
// this project". In that case, look up the item the first try made.
export async function addItem(gh, projectId, contentId) {
  try {
    const r = await gh.graphql(
      `mutation($p:ID!,$c:ID!){ addProjectV2ItemById(input:{projectId:$p,contentId:$c}){ item{ id } } }`,
      { p: projectId, c: contentId },
    )
    return { id: r.addProjectV2ItemById.item.id, values: {} }
  } catch (e) {
    if (!/already exists in this project/i.test(e.message)) throw e
    const r = await gh.graphql(
      `query($c:ID!){ node(id:$c){ ... on Issue{ projectItems(first:50, includeArchived:true){ nodes{ id project{ id } } } } } }`,
      { c: contentId },
    )
    const found = r.node?.projectItems?.nodes?.find((n) => n.project?.id === projectId)
    if (!found) throw e
    return { id: found.id, values: {} }
  }
}

async function getFields(gh, projectId) {
  const r = await gh.graphql(
    `query($p:ID!){ node(id:$p){ ... on ProjectV2{ fields(first:50){ nodes{
      ... on ProjectV2FieldCommon{ id name dataType }
      ... on ProjectV2SingleSelectField{ id name options{ id name } }
    } } } } }`,
    { p: projectId },
  )
  return new Map(r.node.fields.nodes.map((x) => [x.name, { id: x.id, options: x.options || [] }]))
}

async function getItems(gh, projectId) {
  const out = new Map()
  let after = null
  for (;;) {
    const r = await gh.graphql(
      `query($p:ID!,$a:String){ node(id:$p){ ... on ProjectV2{ items(first:100,after:$a){
        pageInfo{ hasNextPage endCursor }
        nodes{ id content{ ... on Issue{ id } }
          fieldValues(first:20){ nodes{
            ... on ProjectV2ItemFieldSingleSelectValue{ name field{ ... on ProjectV2FieldCommon{ name } } }
            ... on ProjectV2ItemFieldNumberValue{ number field{ ... on ProjectV2FieldCommon{ name } } }
          } } }
      } } } }`,
      { p: projectId, a: after },
    )
    const page = r.node.items
    for (const n of page.nodes) {
      if (!n.content?.id) continue
      const values = {}
      for (const v of n.fieldValues.nodes) if (v?.field?.name) values[v.field.name] = v.name ?? v.number
      out.set(n.content.id, { id: n.id, values })
    }
    if (!page.pageInfo.hasNextPage) return out
    after = page.pageInfo.endCursor
  }
}

function readme(plan, repo) {
  const rel = [...plan.releases.values()].map((r) => `- **${r.version} - ${r.name}** (target ${String(r.target).slice(0, 10)}): ${r.goal}`)
  return [
    `# ${plan.project.title}`,
    '',
    String(plan.project.description).trim(),
    '',
    `Design: ${plan.project.design_doc}`,
    '',
    `The plan lives in https://github.com/${repo}/tree/HEAD/planning. Edit the YAML there and run the "Sync planning" workflow.`,
    '',
    '## How to read the board',
    '- Level: Epic > Story > Task. Each story is a sub-issue of its epic, each task a sub-issue of its story.',
    '- Sprint = the issue milestone (Sprint 1, Sprint 2, ...).',
    '- Release = the Release field and the release:<version> label.',
    '- Points = task size estimate (1, 2, 3, 5, 8).',
    '',
    '## Releases',
    ...rel,
  ].join('\n')
}
