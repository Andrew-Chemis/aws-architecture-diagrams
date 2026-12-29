#!/usr/bin/env node
// inventory.mjs: what a CloudFormation template deploys, as a diagram needs it: services, network, connections, and what was left out.
// Usage: inventory.mjs <template.json | template.yaml | cdk.out>...   Reads local files only. Prints names, types and the few settings `DETAILS`
// lists (ports, address ranges, sizes, stages, schedules), never another property value: an environment variable may hold a secret.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from './yaml.mjs';

const die = (msg) => { console.error(msg); process.exit(1); };

// Resource type to the name on the diagram. A type listed here is a node.
export const NODES = {
  __proto__: null, // a template chooses the type name, so `constructor` must not match
  'AWS::ApiGateway::RestApi': 'Amazon API Gateway', 'AWS::ApiGatewayV2::Api': 'Amazon API Gateway', 'AWS::AppSync::GraphQLApi': 'AWS AppSync',
  'AWS::Athena::WorkGroup': 'Amazon Athena', 'AWS::AutoScaling::AutoScalingGroup': 'Amazon EC2 Auto Scaling', 'AWS::Batch::JobQueue': 'AWS Batch',
  'AWS::Bedrock::Agent': 'Amazon Bedrock', 'AWS::Bedrock::KnowledgeBase': 'Amazon Bedrock', 'AWS::CloudFront::Distribution': 'Amazon CloudFront',
  'AWS::CodeBuild::Project': 'AWS CodeBuild', 'AWS::CodeCommit::Repository': 'AWS CodeCommit', 'AWS::CodeDeploy::DeploymentGroup': 'AWS CodeDeploy', 'AWS::ECR::Repository': 'Amazon ECR',
  'AWS::CodePipeline::Pipeline': 'AWS CodePipeline', 'AWS::Cognito::UserPool': 'Amazon Cognito',
  'AWS::DynamoDB::GlobalTable': 'Amazon DynamoDB', 'AWS::DynamoDB::Table': 'Amazon DynamoDB', 'AWS::EC2::Instance': 'Amazon EC2',
  'AWS::EC2::TransitGateway': 'AWS Transit Gateway', 'AWS::ECS::Service': 'Amazon ECS', 'AWS::EFS::FileSystem': 'Amazon EFS', 'AWS::EKS::Cluster': 'Amazon EKS',
  'AWS::ElastiCache::ReplicationGroup': 'Amazon ElastiCache', 'AWS::ElastiCache::CacheCluster': 'Amazon ElastiCache', 'AWS::ElastiCache::ServerlessCache': 'Amazon ElastiCache',
  'AWS::ElasticLoadBalancingV2::LoadBalancer': 'Elastic Load Balancing', 'AWS::Events::EventBus': 'Amazon EventBridge', 'AWS::Events::Rule': 'Amazon EventBridge',
  'AWS::Glue::Job': 'AWS Glue', 'AWS::Kinesis::Stream': 'Amazon Kinesis Data Streams', 'AWS::KinesisFirehose::DeliveryStream': 'Amazon Data Firehose',
  'AWS::Lambda::Function': 'AWS Lambda', 'AWS::MSK::Cluster': 'Amazon MSK', 'AWS::MWAA::Environment': 'Amazon Managed Workflows for Apache Airflow', 'AWS::Neptune::DBCluster': 'Amazon Neptune', 'AWS::DocDB::DBCluster': 'Amazon DocumentDB', 'AWS::AmazonMQ::Broker': 'Amazon MQ', 'AWS::NetworkFirewall::Firewall': 'AWS Network Firewall',
  'AWS::OpenSearchServerless::Collection': 'Amazon OpenSearch Service', 'AWS::OpenSearchService::Domain': 'Amazon OpenSearch Service', 'AWS::Pipes::Pipe': 'Amazon EventBridge',
  'AWS::RDS::DBCluster': 'Amazon Aurora', 'AWS::RDS::DBInstance': 'Amazon RDS', 'AWS::RDS::DBProxy': 'Amazon RDS Proxy', 'AWS::Redshift::Cluster': 'Amazon Redshift',
  'AWS::S3::Bucket': 'Amazon S3', 'AWS::SNS::Topic': 'Amazon SNS', 'AWS::SQS::Queue': 'Amazon SQS', 'AWS::SageMaker::Endpoint': 'Amazon SageMaker AI',
  'AWS::Scheduler::Schedule': 'Amazon EventBridge', 'AWS::StepFunctions::StateMachine': 'AWS Step Functions', 'AWS::WAFv2::WebACL': 'AWS WAF',
  'AWS::Serverless::Function': 'AWS Lambda', 'AWS::Serverless::Api': 'Amazon API Gateway', 'AWS::Serverless::HttpApi': 'Amazon API Gateway', 'AWS::Serverless::SimpleTable': 'Amazon DynamoDB', 'AWS::Serverless::StateMachine': 'AWS Step Functions', 'AWS::Serverless::GraphQLApi': 'AWS AppSync',
};
// Plumbing: left out of a diagram unless it is the story. Anything in neither list is reported, so nothing disappears silently.
const PLUMBING = /^(Custom::|AWS::(CDK|IAM|Logs|KMS|SSM|SecretsManager|CertificateManager|Route53|CloudWatch|ApplicationAutoScaling|CloudFormation|Budgets|XRay|ServiceDiscovery)::|AWS::Lambda::(Permission|Version|Alias|LayerVersion|EventSourceMapping|EventInvokeConfig|Url)|AWS::S3::BucketPolicy|AWS::SQS::QueuePolicy|AWS::SNS::(TopicPolicy|Subscription)|AWS::Events::(EventBusPolicy|Archive|Connection|ApiDestination)|AWS::CloudFront::|AWS::ApiGateway(V2)?::|AWS::Cognito::|AWS::AppSync::|AWS::ECS::(Cluster|TaskDefinition|ClusterCapacityProviderAssociations|CapacityProvider)|AWS::ElasticLoadBalancingV2::|AWS::CodeDeploy::|AWS::RDS::(DBSubnetGroup|DB(Cluster)?ParameterGroup|DBProxyTargetGroup)|AWS::EFS::(MountTarget|AccessPoint)|AWS::EC2::|AWS::AutoScaling::|AWS::ElastiCache::|AWS::WAFv2::|AWS::EKS::|AWS::Scheduler::ScheduleGroup|AWS::Glue::|AWS::Athena::)/;
const NETWORK = { __proto__: null, 'AWS::EC2::InternetGateway': 'internet gateway', 'AWS::EC2::NatGateway': 'NAT gateway', 'AWS::EC2::VPCEndpoint': 'VPC endpoint', 'AWS::EC2::VPNGateway': 'VPN gateway', 'AWS::EC2::VPNConnection': 'VPN connection', 'AWS::DirectConnect::Connection': 'Direct Connect connection', 'AWS::EC2::VPCPeeringConnection': 'VPC peering', 'AWS::EC2::TransitGatewayAttachment': 'transit gateway attachment', 'AWS::EC2::TransitGatewayVpcAttachment': 'transit gateway attachment', 'AWS::EC2::SecurityGroup': 'security group' };

// The settings a reader of the picture asks about, by type: `p` holds the properties, `name(value)` the things a value refers to.
const said = (v) => (['string', 'number'].includes(typeof v) && String(v) ? String(v) : null);
const port = (from, to = from) => (said(from) === null ? '' : `:${from}${to === from ? '' : `-${to}`}`);
const rows = (v) => (Array.isArray(v) ? v : [v]).filter((x) => x !== null && x !== undefined && x !== '');
const events = (p) => Object.values(p.Events ?? {}).filter((e) => e && typeof e === 'object');
// What starts a SAM function: `on POST /orders`, `on rate(1 day)`, `on ecommerce.orders OrderCreated`.
const onEvent = ({ Type, Properties: e = {} }) => {
  const what = [e.Method && String(e.Method).toUpperCase(), e.Path, e.Schedule, ...rows(e.Pattern?.source), ...rows(e.Pattern?.['detail-type'])].filter(said).join(' ');
  return what ? `on ${what}${Type === 'Schedule' || e.Path ? '' : ' event'}` : said(e.BatchSize) && `batches of ${e.BatchSize}`;
};
const DETAILS = {
  __proto__: null,
  'AWS::EC2::VPC': (p) => [p.CidrBlock], 'AWS::EC2::Subnet': (p) => [p.CidrBlock],
  'AWS::EC2::SecurityGroup': (p) => rows(p.SecurityGroupIngress).filter((r) => said(r.CidrIp)).map((r) => `lets in ${r.CidrIp} on ${port(r.FromPort, r.ToPort) || 'every port'}`),
  'AWS::CodePipeline::Pipeline': (p) => [p.Name, p.PipelineType, rows(p.Stages).map((s) => `${s.Name} (${rows(s.Actions).map((a) => `${a.Name}: ${a.ActionTypeId?.Provider}`).join(', ')})`).join(' > ')],
  'AWS::CodeCommit::Repository': (p) => [p.RepositoryName], 'AWS::ECR::Repository': (p) => [p.RepositoryName],
  'AWS::CodeDeploy::DeploymentGroup': (p, name) => [p.DeploymentConfigName, p.DeploymentStyle?.DeploymentType, p.AutoRollbackConfiguration?.Enabled && 'rolls back on failure', name(p.ECSServices) && `deploys ${name(p.ECSServices)}`],
  'AWS::ElasticLoadBalancingV2::LoadBalancer': (p) => [p.Type, p.Scheme],
  'AWS::ElasticLoadBalancingV2::Listener': (p, name) => [`${said(p.Protocol) ?? ''} ${port(p.Port)}`, `on ${name(p.LoadBalancerArn)}`, name(p.DefaultActions) && `to ${name(p.DefaultActions)}`],
  'AWS::ElasticLoadBalancingV2::TargetGroup': (p) => [p.Name, `${said(p.Protocol) ?? ''} ${port(p.Port)}`, p.TargetType],
  'AWS::ECS::Service': (p) => [p.ServiceName, p.LaunchType, said(p.DesiredCount) && `desired count ${p.DesiredCount}`, p.DeploymentController?.Type],
  'AWS::ECS::TaskDefinition': (p) => [said(p.Cpu) && `${p.Cpu} CPU units`, said(p.Memory) && `${p.Memory} MB`, ...rows(p.ContainerDefinitions).map((c) => `container ${c.Name}${rows(c.PortMappings).map((m) => ` ${port(m.ContainerPort)}`).join('')}`)],
  'AWS::Events::Rule': (p) => [p.ScheduleExpression, ...rows(p.EventPattern?.source), ...rows(p.EventPattern?.['detail-type']), ...rows(p.EventPattern?.detail?.referenceName).map((r) => `branch ${said(r)}`)],
  'AWS::Scheduler::Schedule': (p) => [p.ScheduleExpression],
  'AWS::Lambda::Function': (p) => [p.Handler, p.Runtime, said(p.MemorySize) && `${p.MemorySize} MB`, said(p.Timeout) && `${p.Timeout} s`], 'AWS::Serverless::Function': (p) => [p.Handler, p.Runtime, said(p.MemorySize) && `${p.MemorySize} MB`, ...events(p).map(onEvent)],
  'AWS::AppSync::Resolver': (p, name) => [`${said(p.TypeName) ?? ''}.${said(p.FieldName) ?? ''}`, name(p.DataSourceName) && `from ${name(p.DataSourceName)}`],
  'AWS::DynamoDB::Table': (p) => [rows(p.KeySchema).map((k) => k.AttributeName).join(' + ') && `key ${rows(p.KeySchema).map((k) => k.AttributeName).join(' + ')}`, p.StreamSpecification && 'stream', p.BillingMode === 'PAY_PER_REQUEST' && 'on-demand'],
  'AWS::DynamoDB::GlobalTable': (p) => [rows(p.KeySchema).length && `key ${rows(p.KeySchema).map((k) => k.AttributeName).join(' + ')}`, p.StreamSpecification && 'stream', p.BillingMode === 'PAY_PER_REQUEST' && 'on-demand'],
  'AWS::RDS::DBInstance': (p) => [p.Engine, p.DBInstanceClass, String(p.MultiAZ) === 'true' && 'Multi-AZ'], 'AWS::RDS::DBCluster': (p) => [p.Engine, said(p.ServerlessV2ScalingConfiguration?.MaxCapacity) && 'serverless v2'],
  'AWS::ElastiCache::ReplicationGroup': (p) => [p.Engine, p.CacheNodeType], 'AWS::AutoScaling::AutoScalingGroup': (p) => [said(p.MinSize) && `${p.MinSize} to ${p.MaxSize} instances`], 'AWS::EC2::Instance': (p) => [p.InstanceType],
  'AWS::MWAA::Environment': (p) => [said(p.AirflowVersion) && `Airflow ${p.AirflowVersion}`, p.EnvironmentClass, said(p.MaxWorkers) && `${said(p.MinWorkers) ?? 1} to ${p.MaxWorkers} workers`, p.WebserverAccessMode, said(p.DagS3Path) && `DAGs in ${p.DagS3Path}`],
  'AWS::Neptune::DBCluster': (p) => [p.EngineVersion, String(p.IamAuthEnabled) === 'true' && 'IAM sign-in'], 'AWS::Neptune::DBInstance': (p) => [p.DBInstanceClass], 'AWS::AmazonMQ::Broker': (p) => [p.EngineType, p.HostInstanceType, p.DeploymentMode],
  'AWS::ApiGatewayV2::Api': (p) => [p.ProtocolType], 'AWS::Serverless::HttpApi': () => ['HTTP API'], 'AWS::Serverless::Api': () => ['REST API'], 'AWS::ApiGateway::RestApi': () => ['REST API'],
  'AWS::EC2::NatGateway': (p, name) => [name(p.SubnetId) && `in ${name(p.SubnetId)}`], 'AWS::EC2::VPCEndpoint': (p) => [said(p.ServiceName) ?? rows(p.ServiceName?.['Fn::Join']?.[1]).filter(said).join('*'), p.VpcEndpointType],
  'AWS::ApiGatewayV2::Route': (p, name) => [p.RouteKey, name(p.ApiId) && `on ${name(p.ApiId)}`, name(p.Target) && `to ${name(p.Target)}`],
  'AWS::ApiGateway::Resource': (p) => [said(p.PathPart) && `/${p.PathPart}`], 'AWS::Lambda::EventSourceMapping': (p, name) => [said(p.BatchSize) && `batch of ${p.BatchSize} from ${name(p.EventSourceArn)} to ${name(p.FunctionName)}`],
  'AWS::CloudFront::Distribution': (p) => rows(p.DistributionConfig?.CacheBehaviors).map((b) => b.PathPattern),
  'AWS::SQS::Queue': (p) => [String(p.FifoQueue) === 'true' && 'FIFO', said(p.RedrivePolicy?.maxReceiveCount) && `dead letter after ${p.RedrivePolicy.maxReceiveCount}`],
  'AWS::S3::Bucket': (p) => [...rows(p.BucketEncryption?.ServerSideEncryptionConfiguration).map((r) => r.ServerSideEncryptionByDefault?.SSEAlgorithm), p.VersioningConfiguration?.Status === 'Enabled' && 'versioned'],
  'AWS::StepFunctions::StateMachine': (p) => [p.StateMachineType], 'AWS::Serverless::StateMachine': (p) => [p.Type, ...events(p).map(onEvent)],
};

function files(input) {
  if (!fs.existsSync(input)) die(`${input}: no such file or folder`);
  if (!fs.statSync(input).isDirectory()) return [input];
  const found = fs.readdirSync(input, { recursive: true }).filter((f) => /\.template\.(json|ya?ml)$/.test(f) && !/(^|[\\/])asset\./.test(f)).sort();
  if (!found.length) die(`${input}: no *.template.json or *.template.yaml inside. For a CDK app, run the synth and pass cdk.out; name other template files one by one; read Terraform yourself.`);
  return found.map((f) => path.join(input, f));
}

function read(file) {
  let doc;
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  try { doc = /^\s*\{/.test(text) && !/\.ya?ml$/i.test(file) ? JSON.parse(text) : parseYaml(text); } catch (e) { die(`${file}: cannot read it as a template (${e.message}). Read this file yourself, and Terraform too.`); }
  if (!doc?.Resources || typeof doc.Resources !== 'object') die(`${file}: no Resources, so not a CloudFormation template`);
  // A setting may be a reference. Printed inside a sentence it reads as the name it refers to.
  const spell = (v) => {
    if (!v || typeof v !== 'object') return;
    const [[k, x] = [], ...more] = Object.entries(v);
    if (!Array.isArray(v) && !more.length && /^(Ref|Fn::\w+)$/.test(k)) Object.defineProperty(v, 'toString', { value: () => (k === 'Ref' ? String(x) : k === 'Fn::GetAtt' ? [x].flat().join('.') : k === 'Fn::Sub' ? String([x].flat()[0]) : 'not stated') });
    Object.values(v).forEach(spell);
  };
  spell(doc.Resources);
  if (/^AWS::Serverless/.test([doc.Transform].flat().find((x) => /^AWS::Serverless/.test(x)) ?? '')) sam(doc);
  return { file, doc };
}

// What SAM makes of a template on deploy and a reader of the picture needs: the settings all functions share, the API behind an event that
// names none, and the rule behind a schedule.
function sam(doc) {
  const { Resources: all } = doc, shared = doc.Globals ?? {}, both = (a, b) => (a && b && [a, b].every((v) => typeof v === 'object' && !Array.isArray(v)) ? { ...a, ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, both(a[k], v)])) } : b ?? a);
  for (const r of Object.values(all)) if (String(r?.Type).startsWith('AWS::Serverless::')) r.Properties = both(shared[r.Type.split('::')[2]], r.Properties) ?? {};
  for (const [id, r] of Object.entries(all)) for (const [name, e] of Object.entries(/^AWS::Serverless::(Function|StateMachine)$/.test(r?.Type) ? r.Properties.Events ?? {} : {})) {
    const at = { Api: ['RestApiId', 'ServerlessRestApi', 'Api'], HttpApi: ['ApiId', 'ServerlessHttpApi', 'HttpApi'] }[e?.Type];
    if (at && !e.Properties?.[at[0]]) { all[at[1]] ??= { Type: `AWS::Serverless::${at[2]}`, Properties: {} }; e.Properties = { ...e.Properties, [at[0]]: { Ref: at[1] } }; }
    if (/^Schedule(V2)?$/.test(e?.Type) && !Object.hasOwn(all, `${id}${name}`)) all[`${id}${name}`] = { Type: e.Type === 'Schedule' ? 'AWS::Events::Rule' : 'AWS::Scheduler::Schedule', Properties: { ScheduleExpression: e.Properties?.Schedule ?? e.Properties?.ScheduleExpression, Targets: [{ Arn: { Ref: id } }], Target: { Arn: { Ref: id } } } };
  }
}

// Names and types come from the template, which may be someone else's: one line, no control characters, no account number.
const clean = (s) => String(s).replace(/\p{Cc}+/gu, ' ').replace(/(?<!\d)\d{12}(?!\d)/g, '(account)').slice(0, 300);

// Reasons that make two nodes likely to be connected, without showing that one calls the other.
const ENVIRONMENT = 'environment', MAY_CONNECT = 'may connect';
/** Whether a connection's reasons show that it is there, rather than only allow it. */
export const isFirm = (why) => [...why].some((w) => w !== ENVIRONMENT && !w.startsWith(MAY_CONNECT));

/** The templates as one system: every resource, which ones a diagram draws, and the connections between those. */
export function readSystem(inputs) {
  const templates = [...new Set(inputs.flatMap(files))].map(read);

  // Every resource by a key unique across templates, and the exports other templates import by name.
  const all = new Map(), exported = new Map();
  const key = (t, id) => `${t.file}\0${id}`;
  for (const t of templates) for (const [id, r] of Object.entries(t.doc.Resources)) all.set(key(t, id), { t, id, type: String(r?.Type ?? 'no type'), p: r?.Properties || {}, r: r ?? {} });

  // What a nested stack's template takes from the one around it and gives back, and what one stack reads of another by name.
  const inner = new Map(), outer = new Map(), stored = new Map(), busy = new Set();
  // Follows a name to what it stands for elsewhere; a name that leads back to itself stands for nothing.
  const through = (id, go) => { if (busy.has(id)) return; busy.add(id); try { go(); } finally { busy.delete(id); } };
  for (const [k, { t, type, p, r }] of all) {
    const file = type === 'AWS::CloudFormation::Stack' ? r.Metadata?.['aws:asset:path'] ?? p.TemplateURL : type === 'AWS::Serverless::Application' ? p.Location : null;
    const nested = said(file) && templates.find((x) => x !== t && path.resolve(x.file) === path.resolve(path.dirname(t.file), file));
    if (nested) { inner.set(k, nested); outer.set(nested, [...(outer.get(nested) ?? []), { t, p: p.Parameters || {} }]); }
    if (type === 'AWS::SSM::Parameter' && said(p.Name)) stored.set(p.Name, { t, v: p.Value });
  }
  const stackCalled = (name) => templates.find((x) => path.basename(x.file).replace(/(\.nested)?\.template\.(json|ya?ml)$/, '') === name);
  const SSM = /\{\{resolve:ssm(?:-secure)?:([^:}]+)/g;

  /** The resources a value refers to: Ref, Fn::GetAtt, Fn::Sub and Fn::ImportValue, at any depth. */
  function refs(t, value, out = new Set()) {
    const add = (id, rest) => {
      const k = key(t, id), o = String(rest ?? '').match(/^Outputs\.(.+)$/)?.[1];
      if (inner.has(k)) { if (o) through(`${k}\0${o}`, () => refs(inner.get(k), inner.get(k).doc.Outputs?.[o]?.Value, out)); } // what the nested stack gives, not the stack
      else if (all.has(k)) out.add(k);
      else if (outer.get(t)?.some((o) => Object.hasOwn(o.p, id))) through(`${k}\0in`, () => outer.get(t).forEach((o) => refs(o.t, o.p[id], out))); // a template used twice is fed by both
      else { const named = stored.get(t.doc.Parameters?.[id]?.Default); if (named && /SSM/.test(t.doc.Parameters[id].Type)) through(named, () => refs(named.t, named.v, out)); }
    };
    if (typeof value === 'string') { for (const [, name] of value.matchAll(SSM)) if (stored.has(name)) through(stored.get(name), () => refs(stored.get(name).t, stored.get(name).v, out)); }
    else if (Array.isArray(value)) value.forEach((v) => refs(t, v, out));
    else if (value && typeof value === 'object')
      for (const [k, v] of Object.entries(value)) {
        if (k === 'Ref') add(v);
        else if (k === 'Fn::GetAtt') { const [id, ...rest] = [v].flat().join('.').split('.'); add(id, rest.join('.')); }
        else if (k === 'Fn::GetStackOutput') { const from = stackCalled(v?.StackName); if (from) through(`${from.file}\0${v.OutputName}`, () => refs(from, from.doc.Outputs?.[v.OutputName]?.Value, out)); }
        else if (k === 'Fn::ImportValue' && typeof v === 'string') (exported.get(v) || []).forEach((x) => out.add(x));
        else {
          if (k === 'Fn::Sub') for (const [, id, rest] of String(Array.isArray(v) ? v[0] : v).matchAll(/\$\{([\w]+)(?:\.([\w.]+))?\}/g)) add(id, rest);
          refs(t, v, out);
        }
      }
    return out;
  }
  for (const t of templates)
    for (const o of Object.values(t.doc.Outputs || {}))
      if (typeof o?.Export?.Name === 'string') exported.set(o.Export.Name, [...refs(t, o.Value)]);

  // The name a parameter gives to something in another stack: OrdersApiUrl and OrdersApiArn are both `OrdersApi`.
  const FOREIGN = /(Arn|Ur[li]|Endpoint|Name|Id|Ref)$/;
  function params(t, value, out = new Set()) {
    const add = (id) => { if (Object.hasOwn(t.doc.Parameters || {}, id) && FOREIGN.test(id) && !refs(t, { Ref: id }).size) out.add(id.replace(FOREIGN, '')); };
    if (typeof value === 'string') { for (const [, name] of value.matchAll(SSM)) if (!stored.has(name)) out.add(`what SSM parameter ${name} names`); }
    else if (Array.isArray(value)) value.forEach((v) => params(t, v, out));
    else if (value && typeof value === 'object')
      for (const [k, v] of Object.entries(value)) {
        if (k === 'Ref') add(String(v));
        else if (k === 'Fn::GetStackOutput' && !stackCalled(v?.StackName)) out.add(`${said(v?.OutputName) ?? 'an output'} of stack ${said(v?.StackName) ?? 'not stated'}`);
        else if (k === 'Fn::Sub') for (const [, id] of String(Array.isArray(v) ? v[0] : v).matchAll(/\$\{(\w+)\}/g)) add(id);
        params(t, v, out);
      }
    return out;
  }

  // Files with one name (a template.yaml in each folder) go by their folder.
  const named = templates.map((t) => path.basename(t.file)), title = (t) => clean(named.filter((n) => n === path.basename(t.file)).length > 1 ? path.basename(path.dirname(path.resolve(t.file))) : path.basename(t.file));
  const label = (k) => { const { id, r } = all.get(k); return clean((r.Metadata?.['aws:cdk:path'] || '').split('/').slice(1).filter((s) => s !== 'Resource' && s !== 'Default').join('/') || id.replace(/(?<=.)[0-9A-F]{8}$/, '')); };
  // Functions CDK adds for its own custom resources, and the instances of a cluster that is already a node.
  const HELPER = /^(BucketNotificationsHandler|LogRetention|CustomCDK|CustomS3AutoDelete|CustomVpcRestrict|CustomCrossRegion|AWSCDK|AWS679f53fac)/;
  const isNode = (k) => { const r = all.get(k); return Boolean(NODES[r?.type]) && !HELPER.test(r.id) && !(r.type === 'AWS::RDS::DBInstance' && r.p.DBClusterIdentifier) && !/\/framework-(onEvent|isComplete|onTimeout)\//.test(r.r.Metadata?.['aws:cdk:path'] || ''); };
  // A label that several templates use, with the file it is from.
  const homes = new Map();
  for (const [k, { t }] of all) homes.set(label(k), new Set([...(homes.get(label(k)) || []), t]));
  const titled = (k) => (homes.get(label(k)).size > 1 ? `${label(k)} [${title(all.get(k).t)}]` : label(k));
  const edges = new Map();
  const edge = (from, to, why) => {
    if (from === to || !isNode(from) || !isNode(to)) return;
    const e = `${from}\0\0${to}`;
    edges.set(e, new Set([...(edges.get(e) || []), ...why]));
  };
  const link = (froms, tos, ...why) => { for (const a of froms) for (const b of tos) edge(a, b, why); };
  const ofType = (...types) => [...all].filter(([, r]) => types.includes(r.type));

  // Resources that stand for the node behind them: a Function URL or version for its function, a stage for its API.
  const behind = (set) => new Set([...set].flatMap((k) => {
    const { t, type, p } = all.get(k);
    if (/^AWS::Lambda::(Url|Alias|Version)$/.test(type)) return [...refs(t, p.TargetFunctionArn ?? p.FunctionName)];
    if (type === 'AWS::ApiGateway::Stage' || type === 'AWS::ApiGateway::Resource') return [...refs(t, p.RestApiId)];
    if (type === 'AWS::ApiGatewayV2::Stage') return [...refs(t, p.ApiId)];
    if (type === 'AWS::ElasticLoadBalancingV2::Listener') return [...refs(t, p.LoadBalancerArn)];
    return [k];
  }));
  const at = (t, value) => behind(refs(t, value));
  // CDK names a task definition by its family when CodeDeploy takes over the service.
  const taskDefs = (t, p) => { const named = [...refs(t, p.TaskDefinition)].map((k) => all.get(k)); return named.length ? named : ofType('AWS::ECS::TaskDefinition').map(([, r]) => r).filter((r) => r.t === t && said(r.p.Family) && r.p.Family === p.TaskDefinition); };

  for (const [, { t, p }] of ofType('AWS::Lambda::EventSourceMapping')) link(at(t, p.EventSourceArn), at(t, p.FunctionName), 'triggers');
  for (const [, { t, p }] of ofType('AWS::SNS::Subscription')) link(at(t, p.TopicArn), at(t, p.Endpoint), 'subscription');
  for (const [k, { t, p }] of ofType('AWS::Events::Rule')) { link([k], at(t, (p.Targets || []).map?.((x) => x.Arn)), 'rule target'); link(at(t, p.EventPattern), [k], 'event source'); link(at(t, p.EventBusName), [k], 'bus'); }
  for (const [k, { t, p }] of ofType('AWS::Scheduler::Schedule')) link([k], at(t, p.Target?.Arn), 'schedule target');
  for (const [k, { t, p }] of ofType('AWS::Pipes::Pipe')) { link(at(t, p.Source), [k], 'pipe source'); link([k], at(t, p.Target), 'pipe target'); }
  for (const [k, { t, p }] of ofType('AWS::S3::Bucket')) link([k], at(t, p.NotificationConfiguration), 'notification');
  for (const [, { t, p }] of ofType('Custom::S3BucketNotifications')) link(at(t, p.BucketName), at(t, p.NotificationConfiguration), 'notification');
  for (const [, { t, p }] of ofType('AWS::ApiGatewayV2::Integration')) link(at(t, p.ApiId), at(t, [p.IntegrationUri, p.RequestParameters]), 'integration');
  for (const [, { t, p }] of ofType('AWS::ApiGateway::Method')) link(at(t, p.RestApiId), at(t, [p.Integration?.Uri, p.Integration?.RequestTemplates]), 'integration');
  for (const [, { t, p }] of ofType('AWS::ApiGatewayV2::Authorizer')) link(at(t, p.ApiId), at(t, [p.JwtConfiguration, p.AuthorizerUri]), 'authorizer');
  for (const [, { t, p }] of ofType('AWS::ApiGateway::Authorizer')) link(at(t, p.RestApiId), at(t, [p.ProviderARNs, p.AuthorizerUri]), 'authorizer');
  for (const [k, { t, p }] of ofType('AWS::CloudFront::Distribution')) { link([k], at(t, p.DistributionConfig?.Origins), 'origin'); link(at(t, p.DistributionConfig?.WebACLId), [k], 'protects'); }
  for (const [, { t, p }] of ofType('AWS::WAFv2::WebACLAssociation')) link(at(t, p.WebACLArn), at(t, p.ResourceArn), 'protects');
  for (const [k, { t, p }] of ofType('AWS::StepFunctions::StateMachine', 'AWS::Serverless::StateMachine')) link([k], at(t, [p.DefinitionString, p.Definition, p.DefinitionSubstitutions]), 'runs');
  for (const [k, { t, p }] of ofType('AWS::Lambda::Function', 'AWS::Serverless::Function')) { link([k], at(t, p.Environment), ENVIRONMENT); link([k], at(t, p.DeadLetterConfig), 'dead letter'); }
  for (const [k, { t, p }] of ofType('AWS::SQS::Queue')) link([k], at(t, p.RedrivePolicy), 'dead letter');
  for (const [k, { t, p }] of ofType('AWS::ECS::Service')) {
    for (const task of taskDefs(t, p)) for (const { Image, ...c } of rows(task.p.ContainerDefinitions)) { link([k], at(task.t, c), ENVIRONMENT); link([k], at(task.t, Image), 'pulls image'); }
    for (const target of refs(t, p.LoadBalancers)) for (const [, l] of ofType('AWS::ElasticLoadBalancingV2::Listener', 'AWS::ElasticLoadBalancingV2::ListenerRule')) {
      if (!refs(l.t, [l.p.DefaultActions, l.p.Actions]).has(target)) continue;
      const listeners = l.type.endsWith('Rule') ? [...refs(l.t, l.p.ListenerArn)].map((x) => all.get(x)) : [l];
      for (const x of listeners) link(at(x.t, x.p.LoadBalancerArn), [k], 'load balancer');
    }
  }

  for (const [k, { t, p }] of ofType('AWS::CodePipeline::Pipeline')) for (const s of rows(p.Stages)) for (const a of rows(s.Actions)) link([k], at(t, a.Configuration), `stage ${said(s.Name) ?? ''}`);
  for (const [k, { t, p }] of ofType('AWS::CodeDeploy::DeploymentGroup')) { link([k], at(t, p.ECSServices), 'deploys'); link([k], at(t, p.LoadBalancerInfo), 'shifts traffic'); }
  for (const [, { t, p }] of ofType('AWS::AppSync::DataSource')) link(at(t, p.ApiId), at(t, [p.LambdaConfig, p.DynamoDBConfig, p.EventBridgeConfig, p.OpenSearchServiceConfig, p.RelationalDatabaseConfig]), 'data source');
  for (const [k, { t, p }] of ofType('AWS::Cognito::UserPool')) link([k], at(t, p.LambdaConfig), 'triggers');
  for (const [k, { t, p }] of ofType('AWS::KinesisFirehose::DeliveryStream')) {
    link(at(t, p.KinesisStreamSourceConfiguration?.KinesisStreamARN), [k], 'source');
    for (const [name, v] of Object.entries(p)) if (name.endsWith('DestinationConfiguration')) link([k], at(t, [v.BucketARN, v.DomainARN, v.ClusterJDBCURL, v.CollectionEndpoint]), 'delivers to');
  }
  for (const [k, { t, p }] of ofType('AWS::Serverless::Function', 'AWS::Serverless::StateMachine')) { // SAM writes triggers and grants on the function itself
    for (const e of events(p)) link(at(t, e.Properties), [k], 'triggers');
    for (const s of rows(p.Policies)) if (s && typeof s === 'object' && !s.Statement) for (const [name, v] of Object.entries(s)) link([k], at(t, v), `allowed by ${name}`);
  }

  // What a role may do, from the policies attached to it, for each compute node that runs as that role.
  const VERBS = [[/:(Get|Query|Scan|BatchGet|List|Read|Receive)/i, 'reads'], [/:(Put|Update|Delete|BatchWrite|Write|Create|Abort)/i, 'writes'], [/:(Send|Publish)/i, 'sends'], [/:(Invoke|Start)/i, 'invokes'], [/:\*$|^\*$/, 'full access']];
  const verbsOf = (s) => { const v = VERBS.filter(([re]) => [s.Action || []].flat().some((a) => re.test(a))).map(([, w]) => w); return v.length ? v : ['allowed']; };
  for (const [k, { t, p }] of ofType('AWS::Serverless::Function', 'AWS::Serverless::StateMachine')) for (const s of rows(p.Policies).flatMap((d) => rows(d?.Statement))) if (s.Effect !== 'Deny') link([k], at(t, s.Resource), ...verbsOf(s));
  for (const [k, { t, p }] of ofType('AWS::MWAA::Environment')) link([k], at(t, p.SourceBucketArn), 'reads DAGs from');
  const roleOf = new Map();
  for (const [k, { t, type, p }] of all) {
    const roles = type === 'AWS::ECS::Service' ? taskDefs(t, p).flatMap((d) => [...refs(d.t, d.p.TaskRoleArn)]) : [...refs(t, [p.Role, p.RoleArn, p.ExecutionRoleArn])];
    if (isNode(k)) for (const role of roles) roleOf.set(role, [...(roleOf.get(role) || []), k]);
  }
  const grants = [...ofType('AWS::IAM::Policy', 'AWS::IAM::ManagedPolicy')].map(([, { t, p }]) => [t, refs(t, p.Roles), p.PolicyDocument]);
  for (const [k, { t, p }] of ofType('AWS::IAM::Role')) for (const x of p.Policies || []) grants.push([t, [k], x.PolicyDocument]);
  for (const [t, roles, doc] of grants)
    for (const s of [doc?.Statement || []].flat()) {
      if (s.Effect === 'Deny') continue;
      for (const role of roles) link(roleOf.get(role) || [], at(t, s.Resource), ...verbsOf(s));
    }

  // A trigger already says how a consumer reads its source, so the grant to read it is not a second arrow.
  for (const [e, why] of [...edges]) {
    const [a, b] = e.split('\0\0');
    if (edges.get(`${b}\0\0${a}`)?.has('triggers') && [...why].every((w) => ['reads', 'writes', 'full access', 'allowed'].includes(w))) edges.delete(e);
  }

  // Which security groups each node carries, and what their rules let through: the network's own statement of who calls whom.
  const groupsOf = ({ t, p }) => [...refs(t, [p.VpcConfig, p.SecurityGroups, p.SecurityGroupIds, p.VPCSecurityGroups, p.VPCSecurityGroupIds, p.VpcSecurityGroupIds, p.NetworkConfiguration, p.VPCOptions, p.BrokerNodeGroupInfo, p.ResourcesVpcConfig])].filter((g) => all.get(g).type === 'AWS::EC2::SecurityGroup');
  const members = new Map();
  for (const [k, r] of all) if (isNode(k)) for (const g of groupsOf(r)) members.set(g, [...(members.get(g) || []), k]);
  const rules = [
    ...ofType('AWS::EC2::SecurityGroupIngress').map(([, { t, p }]) => [t, refs(t, p.GroupId), p]),
    ...ofType('AWS::EC2::SecurityGroup').flatMap(([k, { t, p }]) => [p.SecurityGroupIngress || []].flat().map((rule) => [t, [k], rule ?? {}])),
  ];
  for (const [t, into, rule] of rules)
    for (const from of refs(t, rule.SourceSecurityGroupId))
      for (const to of into) {
        const port = [rule.FromPort, rule.ToPort].every((x) => typeof x === 'number') ? ` on ${rule.FromPort === rule.ToPort ? rule.FromPort : `${rule.FromPort}-${rule.ToPort}`}` : '';
        link(members.get(from) || [], members.get(to) || [], `${MAY_CONNECT}${port}`);
      }

  // The same for what a stack takes as a parameter: another stack's API, bus or table.
  const outside = new Map();
  const beyond = (from, to, why) => { const e = `${from} -> ${to}`; outside.set(e, new Set([...(outside.get(e) || []), why])); };
  for (const [t, roles, doc] of grants) for (const role of roles) for (const k of roleOf.get(role) || []) for (const x of params(t, [doc?.Statement || []].flat().map((s) => s.Resource))) beyond(titled(k), x, 'allowed');
  for (const [k, { t, type, p }] of all) {
    if (!isNode(k)) continue;
    for (const x of params(t, p.Environment)) beyond(titled(k), x, ENVIRONMENT);
    if (!/^AWS::Serverless::(Function|StateMachine)$/.test(type)) continue;
    for (const x of params(t, rows(p.Policies).map((s) => rows(s?.Statement).map((q) => q.Resource)))) beyond(titled(k), x, 'allowed');
    for (const e of events(p)) for (const x of params(t, e.Properties)) beyond(x, titled(k), onEvent(e) || 'triggers');
  }
  for (const [, { t, p }] of ofType('AWS::AppSync::DataSource')) for (const api of at(t, p.ApiId)) for (const x of params(t, [p.LambdaConfig, p.DynamoDBConfig, p.EventBridgeConfig, p.HttpConfig])) beyond(titled(api), x, 'data source');
  for (const [k, { t, p }] of ofType('AWS::Events::Rule')) for (const x of params(t, p.EventBusName)) beyond(x, titled(k), 'bus');

  // One resource naming two nodes, or a node naming another, with no connection read from it: said, not dropped.
  const joined = (a, b) => edges.has(`${a}\0\0${b}`) || edges.has(`${b}\0\0${a}`);
  const unread = new Map();
  const pairsOf = (list) => list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b]));
  for (const [k, { t, type, p }] of all) {
    if (/^AWS::(IAM|EC2::SecurityGroup|CloudWatch|Logs|KMS)/.test(type) || HELPER.test(all.get(k).id)) continue;
    const named = [...at(t, p)].filter((x) => x !== k && isNode(x));
    for (const [a, b] of isNode(k) ? named.map((x) => [k, x]) : pairsOf(named))
      if (!joined(a, b)) unread.set([a, b].sort().join('\0\0'), [a, b, type]);
  }
  return { templates, all, refs, title, titled, outside, label, isNode, edges, joined, members, unread: [...unread.values()] };
}

function print(inputs) {
  const { templates, all, refs, title, titled, outside, label, isNode, edges, members, unread } = readSystem(inputs);
  const group = (list, by) => [...Map.groupBy(list, by)].sort((a, b) => a[0].localeCompare(b[0]));
  for (const t of templates) {
    const mine = [...all].filter(([, r]) => r.t === t);
    console.log(`# ${title(t)} (${mine.length} resources)`);
    if (said(t.doc.Description)) console.log(`says: ${clean(t.doc.Description)}`);
    const nodes = mine.filter(([k]) => isNode(k));
    if (nodes.length) console.log('services');
    for (const [name, list] of group(nodes, ([, r]) => NODES[r.type])) console.log(`  ${name}: ${list.map(([k]) => label(k)).join(', ')}`);

    const vpcs = mine.filter(([, r]) => r.type === 'AWS::EC2::VPC'), subnets = mine.filter(([, r]) => r.type === 'AWS::EC2::Subnet');
    const parts = mine.filter(([, r]) => NETWORK[r.type]);
    if (vpcs.length || subnets.length || parts.length) console.log('network');
    for (const [k] of vpcs) console.log(`  VPC: ${label(k)}`);
    const zone = (r) => { const z = r.p.AvailabilityZone; return typeof z === 'string' ? clean(z) : z?.['Fn::Select'] ? `AZ ${Number(z['Fn::Select'][0]) + 1}` : 'AZ not stated'; };
    // Public means a default route to an internet gateway; without route tables in the template, the subnet's own setting.
    const open = new Set(), routed = new Set(), out = new Map();
    const toInternet = new Set(mine.filter(([, r]) => r.type === 'AWS::EC2::Route' && [...refs(t, r.p.GatewayId)].some((g) => all.get(g).type === 'AWS::EC2::InternetGateway'))
      .flatMap(([, r]) => [...refs(t, r.p.RouteTableId)]));
    const nat = new Map(mine.filter(([, r]) => r.type === 'AWS::EC2::Route').flatMap(([, r]) => [...refs(t, r.p.RouteTableId)].map((table) => [table, [...refs(t, r.p.NatGatewayId)].map(label).join()])).filter(([, n]) => n));
    for (const [, { p }] of mine.filter(([, r]) => r.type === 'AWS::EC2::SubnetRouteTableAssociation'))
      for (const s of refs(t, p.SubnetId)) for (const table of refs(t, p.RouteTableId)) {
        routed.add(s);
        if (nat.has(table)) out.set(s, nat.get(table));
        if (toInternet.has(table)) open.add(s);
      }
    for (const [z, list] of group(subnets, ([, r]) => `${vpcs.length > 1 ? `${[...refs(t, r.p.VpcId)].map(label).join() || 'VPC not stated'}, ` : ''}${zone(r)}`))
      console.log(`  ${z}: ${list.map(([k, r]) => `${label(k)} (${(routed.has(k) ? open.has(k) : r.p.MapPublicIpOnLaunch === true) ? 'public' : `private${out.has(k) ? `, out through ${out.get(k)}` : routed.has(k) ? ', no way out' : ''}`})`).join(', ')}`);
    for (const [name, list] of group(parts, ([, r]) => NETWORK[r.type])) console.log(`  ${name}: ${list.map(([k]) => label(k)).join(', ')}`);

    for (const [k] of parts) if (members.has(k)) console.log(`  ${label(k)} is on ${members.get(k).map(label).join(', ')}`);
    const subnetsOf = ({ p }) => {
      const groups = [...refs(t, [p.DBSubnetGroupName, p.CacheSubnetGroupName])].map((g) => [all.get(g).p.SubnetIds]);
      return [...refs(t, [groups, p.VpcConfig, p.VPCZoneIdentifier, p.Subnets, p.SubnetId, p.NetworkConfiguration, p.VPCOptions, p.BrokerNodeGroupInfo, p.ResourcesVpcConfig, p.SubnetIds])].filter((s) => all.get(s).type === 'AWS::EC2::Subnet');
    };
    const placed = nodes.map(([k, r]) => [k, subnetsOf(r)]).filter(([, s]) => s.length);
    for (const [k, s] of placed) console.log(`  ${label(k)} runs in ${s.map(label).join(', ')}`);

    const told = mine.filter(([k, r]) => DETAILS[r.type] && (isNode(k) || !NODES[r.type] || r.type === 'AWS::RDS::DBInstance')).map(([k, r]) => {
      const name = (v) => [...refs(t, v)].map(label).join(', ');
      return [k, DETAILS[r.type](r.p, name).filter((v) => typeof v === 'string' || typeof v === 'number').map((v) => clean(v).trim()).filter(Boolean)];
    }).filter(([, d]) => d.length);
    const custom = mine.filter(([, r]) => /^(Custom::|AWS::CloudFormation::CustomResource)/.test(r.type)).map(([k, r]) => [k, [...refs(t, { ...r.p, ServiceToken: null })].filter(isNode).map(label)]).filter(([, on]) => on.length);
    if (told.length || custom.length) console.log('details');
    for (const [k, d] of told) console.log(`  ${label(k)}: ${d.join('; ')}`);
    for (const [k, on] of custom) console.log(`  ${label(k)}: custom resource, runs on stack deploy; uses ${on.join(', ')}`);

    const rest = mine.filter(([k, r]) => !isNode(k) && !NETWORK[r.type] && !/^AWS::EC2::(VPC|Subnet)$/.test(r.type));
    const count = (list) => group(list, ([, r]) => r.type).map(([type, l]) => `${clean(type).replace('AWS::', '')} ${l.length}`).join(', ');
    const plumbing = ([, r]) => PLUMBING.test(r.type) || Boolean(NODES[r.type]);
    const [omitted, unknown] = [rest.filter(plumbing), rest.filter((x) => !plumbing(x))];
    if (unknown.length) console.log(`not classified, decide yourself: ${count(unknown)}`);
    if (omitted.length) console.log(`left out: ${count(omitted)}`);
    console.log('');
  }
  if (edges.size) console.log('connections (declared in the templates; the arrow points away from the caller)');
  else console.log('connections: none found in the templates; read the code for them');
  for (const [e, why] of edges) { const [a, b] = e.split('\0\0'); console.log(`  ${titled(a)} -> ${titled(b)} (${[...why].join(', ')})`); }
  if (outside.size) console.log('connections with another stack (a template names the other end by a parameter)');
  for (const [e, why] of outside) console.log(`  ${clean(e)} (${[...why].map(clean).join(', ')})`);
  if (unread.length) console.log('unread (one names the other and no rule here says how; look at the code)');
  for (const [a, b, type] of unread) console.log(`  ${titled(a)} and ${titled(b)}, in ${clean(type).replace('AWS::', '')}`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const inputs = process.argv.slice(2);
  if (!inputs.length) die('usage: inventory.mjs <template.json | template.yaml | cdk.out>...');
  try { print(inputs); } catch (e) { die(`cannot make sense of these templates (${e.message}); read them yourself`); }
}
