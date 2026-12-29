#!/usr/bin/env node
// inventory.mjs: what a CloudFormation template deploys, as a diagram needs it: services, network, connections, and what was left out.
// Usage: inventory.mjs <template.json | template.yaml | cdk.out>...   Reads local files only; prints names and types, never a property value.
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
  'AWS::CodeBuild::Project': 'AWS CodeBuild', 'AWS::CodePipeline::Pipeline': 'AWS CodePipeline', 'AWS::Cognito::UserPool': 'Amazon Cognito',
  'AWS::DynamoDB::GlobalTable': 'Amazon DynamoDB', 'AWS::DynamoDB::Table': 'Amazon DynamoDB', 'AWS::EC2::Instance': 'Amazon EC2',
  'AWS::EC2::TransitGateway': 'AWS Transit Gateway', 'AWS::ECS::Service': 'Amazon ECS', 'AWS::EFS::FileSystem': 'Amazon EFS', 'AWS::EKS::Cluster': 'Amazon EKS',
  'AWS::ElastiCache::ReplicationGroup': 'Amazon ElastiCache', 'AWS::ElastiCache::CacheCluster': 'Amazon ElastiCache', 'AWS::ElastiCache::ServerlessCache': 'Amazon ElastiCache',
  'AWS::ElasticLoadBalancingV2::LoadBalancer': 'Elastic Load Balancing', 'AWS::Events::EventBus': 'Amazon EventBridge', 'AWS::Events::Rule': 'Amazon EventBridge',
  'AWS::Glue::Job': 'AWS Glue', 'AWS::Kinesis::Stream': 'Amazon Kinesis Data Streams', 'AWS::KinesisFirehose::DeliveryStream': 'Amazon Data Firehose',
  'AWS::Lambda::Function': 'AWS Lambda', 'AWS::MSK::Cluster': 'Amazon MSK', 'AWS::NetworkFirewall::Firewall': 'AWS Network Firewall',
  'AWS::OpenSearchServerless::Collection': 'Amazon OpenSearch Service', 'AWS::OpenSearchService::Domain': 'Amazon OpenSearch Service', 'AWS::Pipes::Pipe': 'Amazon EventBridge',
  'AWS::RDS::DBCluster': 'Amazon Aurora', 'AWS::RDS::DBInstance': 'Amazon RDS', 'AWS::RDS::DBProxy': 'Amazon RDS Proxy', 'AWS::Redshift::Cluster': 'Amazon Redshift',
  'AWS::S3::Bucket': 'Amazon S3', 'AWS::SNS::Topic': 'Amazon SNS', 'AWS::SQS::Queue': 'Amazon SQS', 'AWS::SageMaker::Endpoint': 'Amazon SageMaker AI',
  'AWS::Scheduler::Schedule': 'Amazon EventBridge', 'AWS::StepFunctions::StateMachine': 'AWS Step Functions', 'AWS::WAFv2::WebACL': 'AWS WAF',
  'AWS::Serverless::Function': 'AWS Lambda', 'AWS::Serverless::Api': 'Amazon API Gateway', 'AWS::Serverless::HttpApi': 'Amazon API Gateway', 'AWS::Serverless::SimpleTable': 'Amazon DynamoDB',
};
// Plumbing: left out of a diagram unless it is the story. Anything in neither list is reported, so nothing disappears silently.
const PLUMBING = /^(Custom::|AWS::(CDK|IAM|Logs|KMS|SSM|SecretsManager|CertificateManager|Route53|CloudWatch|ApplicationAutoScaling|CloudFormation|Budgets|XRay|ServiceDiscovery)::|AWS::Lambda::(Permission|Version|Alias|LayerVersion|EventSourceMapping|EventInvokeConfig|Url)|AWS::S3::BucketPolicy|AWS::SQS::QueuePolicy|AWS::SNS::(TopicPolicy|Subscription)|AWS::Events::(EventBusPolicy|Archive|Connection|ApiDestination)|AWS::CloudFront::|AWS::ApiGateway(V2)?::|AWS::Cognito::|AWS::AppSync::|AWS::ECS::(Cluster|TaskDefinition|ClusterCapacityProviderAssociations|CapacityProvider)|AWS::ElasticLoadBalancingV2::|AWS::RDS::(DBSubnetGroup|DB(Cluster)?ParameterGroup|DBProxyTargetGroup)|AWS::EFS::(MountTarget|AccessPoint)|AWS::EC2::|AWS::AutoScaling::|AWS::ElastiCache::|AWS::WAFv2::|AWS::EKS::|AWS::Scheduler::ScheduleGroup|AWS::Glue::|AWS::Athena::)/;
const NETWORK = { __proto__: null, 'AWS::EC2::InternetGateway': 'internet gateway', 'AWS::EC2::NatGateway': 'NAT gateway', 'AWS::EC2::VPCEndpoint': 'VPC endpoint', 'AWS::EC2::VPNGateway': 'VPN gateway', 'AWS::EC2::VPNConnection': 'VPN connection', 'AWS::DirectConnect::Connection': 'Direct Connect connection', 'AWS::EC2::VPCPeeringConnection': 'VPC peering', 'AWS::EC2::TransitGatewayAttachment': 'transit gateway attachment', 'AWS::EC2::TransitGatewayVpcAttachment': 'transit gateway attachment', 'AWS::EC2::SecurityGroup': 'security group' };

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
  if (!doc?.Resources) die(`${file}: no Resources, so not a CloudFormation template`);
  return { file, doc };
}

// Names and types come from the template, which may be someone else's: one line, no control characters, no account number.
const clean = (s) => String(s).replace(/\p{Cc}+/gu, ' ').replace(/\b\d{12}\b/g, '(account)').slice(0, 120);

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
  for (const t of templates) for (const [id, r] of Object.entries(t.doc.Resources)) all.set(key(t, id), { t, id, type: r.Type, p: r.Properties || {}, r });

  /** The resources a value refers to: Ref, Fn::GetAtt, Fn::Sub and Fn::ImportValue, at any depth. */
  function refs(t, value, out = new Set()) {
    const add = (id) => { if (all.has(key(t, id))) out.add(key(t, id)); };
    if (Array.isArray(value)) value.forEach((v) => refs(t, v, out));
    else if (value && typeof value === 'object')
      for (const [k, v] of Object.entries(value)) {
        if (k === 'Ref') add(v);
        else if (k === 'Fn::GetAtt') add(Array.isArray(v) ? v[0] : String(v).split('.')[0]);
        else if (k === 'Fn::ImportValue' && typeof v === 'string') (exported.get(v) || []).forEach((x) => out.add(x));
        else {
          if (k === 'Fn::Sub') for (const [, id] of String(Array.isArray(v) ? v[0] : v).matchAll(/\$\{([\w]+)(?:\.[\w.]+)?\}/g)) add(id);
          refs(t, v, out);
        }
      }
    return out;
  }
  for (const t of templates)
    for (const o of Object.values(t.doc.Outputs || {}))
      if (typeof o.Export?.Name === 'string') exported.set(o.Export.Name, [...refs(t, o.Value)]);

  const label = (k) => { const { id, r } = all.get(k); return clean((r.Metadata?.['aws:cdk:path'] || '').split('/').slice(1).filter((s) => s !== 'Resource' && s !== 'Default').join('/') || id.replace(/(?<=.)[0-9A-F]{8}$/, '')); };
  // Functions CDK adds for its own custom resources, and the instances of a cluster that is already a node.
  const HELPER = /^(BucketNotificationsHandler|LogRetention|CustomCDK|CustomS3AutoDelete|CustomVpcRestrict|CustomCrossRegion|AWSCDK|AWS679f53fac)/;
  const isNode = (k) => { const r = all.get(k); return Boolean(NODES[r?.type]) && !HELPER.test(r.id) && !(r.type === 'AWS::RDS::DBInstance' && r.p.DBClusterIdentifier) && !/\/framework-(onEvent|isComplete|onTimeout)\//.test(r.r.Metadata?.['aws:cdk:path'] || ''); };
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
    return [k];
  }));
  const at = (t, value) => behind(refs(t, value));
  const taskDefs = (t, p) => [...refs(t, p.TaskDefinition)].map((k) => all.get(k));

  for (const [, { t, p }] of ofType('AWS::Lambda::EventSourceMapping')) link(at(t, p.EventSourceArn), at(t, p.FunctionName), 'triggers');
  for (const [, { t, p }] of ofType('AWS::SNS::Subscription')) link(at(t, p.TopicArn), at(t, p.Endpoint), 'subscription');
  for (const [k, { t, p }] of ofType('AWS::Events::Rule')) { link([k], at(t, (p.Targets || []).map?.((x) => x.Arn)), 'rule target'); link(at(t, p.EventBusName), [k], 'bus'); }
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
  for (const [k, { t, p }] of ofType('AWS::StepFunctions::StateMachine')) link([k], at(t, [p.DefinitionString, p.DefinitionSubstitutions]), 'runs');
  for (const [k, { t, p }] of ofType('AWS::Lambda::Function', 'AWS::Serverless::Function')) { link([k], at(t, p.Environment), ENVIRONMENT); link([k], at(t, p.DeadLetterConfig), 'dead letter'); }
  for (const [k, { t, p }] of ofType('AWS::SQS::Queue')) link([k], at(t, p.RedrivePolicy), 'dead letter');
  for (const [k, { t, p }] of ofType('AWS::ECS::Service')) {
    for (const task of taskDefs(t, p)) link([k], at(task.t, task.p.ContainerDefinitions), ENVIRONMENT);
    for (const target of refs(t, p.LoadBalancers)) for (const [, l] of ofType('AWS::ElasticLoadBalancingV2::Listener', 'AWS::ElasticLoadBalancingV2::ListenerRule')) {
      if (!refs(l.t, [l.p.DefaultActions, l.p.Actions]).has(target)) continue;
      const listeners = l.type.endsWith('Rule') ? [...refs(l.t, l.p.ListenerArn)].map((x) => all.get(x)) : [l];
      for (const x of listeners) link(at(x.t, x.p.LoadBalancerArn), [k], 'load balancer');
    }
  }

  for (const [, { t, p }] of ofType('AWS::AppSync::DataSource')) link(at(t, p.ApiId), at(t, [p.LambdaConfig, p.DynamoDBConfig, p.EventBridgeConfig, p.OpenSearchServiceConfig, p.RelationalDatabaseConfig]), 'data source');
  for (const [k, { t, p }] of ofType('AWS::Cognito::UserPool')) link([k], at(t, p.LambdaConfig), 'triggers');
  for (const [k, { t, p }] of ofType('AWS::KinesisFirehose::DeliveryStream')) {
    link(at(t, p.KinesisStreamSourceConfiguration?.KinesisStreamARN), [k], 'source');
    for (const [name, v] of Object.entries(p)) if (name.endsWith('DestinationConfiguration')) link([k], at(t, [v.BucketARN, v.DomainARN, v.ClusterJDBCURL, v.CollectionEndpoint]), 'delivers to');
  }
  for (const [k, { t, p }] of ofType('AWS::Serverless::Function')) { // SAM writes triggers and grants on the function itself
    for (const e of Object.values(p.Events || {})) link(at(t, e.Properties), [k], 'triggers');
    link([k], at(t, p.Policies), 'allowed');
  }

  // What a role may do, from the policies attached to it, for each compute node that runs as that role.
  const VERBS = [[/:(Get|Query|Scan|BatchGet|List|Read|Receive)/i, 'reads'], [/:(Put|Update|Delete|BatchWrite|Write|Create|Abort)/i, 'writes'], [/:(Send|Publish)/i, 'sends'], [/:(Invoke|Start)/i, 'invokes'], [/:\*$|^\*$/, 'full access']];
  const roleOf = new Map();
  for (const [k, { t, type, p }] of all) {
    const roles = type === 'AWS::ECS::Service' ? taskDefs(t, p).flatMap((d) => [...refs(d.t, d.p.TaskRoleArn)]) : [...refs(t, [p.Role, p.RoleArn])];
    if (isNode(k)) for (const role of roles) roleOf.set(role, [...(roleOf.get(role) || []), k]);
  }
  const grants = [...ofType('AWS::IAM::Policy', 'AWS::IAM::ManagedPolicy')].map(([, { t, p }]) => [t, refs(t, p.Roles), p.PolicyDocument]);
  for (const [k, { t, p }] of ofType('AWS::IAM::Role')) for (const x of p.Policies || []) grants.push([t, [k], x.PolicyDocument]);
  for (const [t, roles, doc] of grants)
    for (const s of [doc?.Statement || []].flat()) {
      if (s.Effect === 'Deny') continue;
      const verbs = VERBS.filter(([re]) => [s.Action || []].flat().some((a) => re.test(a))).map(([, v]) => v);
      for (const role of roles) link(roleOf.get(role) || [], at(t, s.Resource), ...(verbs.length ? verbs : ['allowed']));
    }

  // A trigger already says how a consumer reads its source, so the grant to read it is not a second arrow.
  for (const [e, why] of [...edges]) {
    const [a, b] = e.split('\0\0');
    if (edges.get(`${b}\0\0${a}`)?.has('triggers') && [...why].every((w) => ['reads', 'writes', 'allowed'].includes(w))) edges.delete(e);
  }

  // Which security groups each node carries, and what their rules let through: the network's own statement of who calls whom.
  const groupsOf = ({ t, p }) => [...refs(t, [p.VpcConfig, p.SecurityGroups, p.SecurityGroupIds, p.VPCSecurityGroups, p.VPCSecurityGroupIds, p.VpcSecurityGroupIds, p.NetworkConfiguration, p.VPCOptions, p.BrokerNodeGroupInfo, p.ResourcesVpcConfig])].filter((g) => all.get(g).type === 'AWS::EC2::SecurityGroup');
  const members = new Map();
  for (const [k, r] of all) if (isNode(k)) for (const g of groupsOf(r)) members.set(g, [...(members.get(g) || []), k]);
  const rules = [
    ...ofType('AWS::EC2::SecurityGroupIngress').map(([, { t, p }]) => [t, refs(t, p.GroupId), p]),
    ...ofType('AWS::EC2::SecurityGroup').flatMap(([k, { t, p }]) => [p.SecurityGroupIngress || []].flat().map((rule) => [t, [k], rule])),
  ];
  for (const [t, into, rule] of rules)
    for (const from of refs(t, rule.SourceSecurityGroupId))
      for (const to of into) {
        const port = [rule.FromPort, rule.ToPort].every((x) => typeof x === 'number') ? ` on ${rule.FromPort === rule.ToPort ? rule.FromPort : `${rule.FromPort}-${rule.ToPort}`}` : '';
        link(members.get(from) || [], members.get(to) || [], `${MAY_CONNECT}${port}`);
      }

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
  return { templates, all, refs, label, isNode, edges, joined, members, unread: [...unread.values()] };
}

function print(inputs) {
  const { templates, all, refs, label, isNode, edges, members, unread } = readSystem(inputs);
  const group = (list, by) => [...Map.groupBy(list, by)].sort((a, b) => a[0].localeCompare(b[0]));
  for (const t of templates) {
    const mine = [...all].filter(([, r]) => r.t === t);
    console.log(`# ${clean(path.basename(t.file))} (${mine.length} resources)`);
    const nodes = mine.filter(([k]) => isNode(k));
    if (nodes.length) console.log('services');
    for (const [name, list] of group(nodes, ([, r]) => NODES[r.type])) console.log(`  ${name}: ${list.map(([k]) => label(k)).join(', ')}`);

    const vpcs = mine.filter(([, r]) => r.type === 'AWS::EC2::VPC'), subnets = mine.filter(([, r]) => r.type === 'AWS::EC2::Subnet');
    const parts = mine.filter(([, r]) => NETWORK[r.type]);
    if (vpcs.length || subnets.length || parts.length) console.log('network');
    for (const [k] of vpcs) console.log(`  VPC: ${label(k)}`);
    const zone = (r) => { const z = r.p.AvailabilityZone; return typeof z === 'string' ? clean(z) : z?.['Fn::Select'] ? `AZ ${Number(z['Fn::Select'][0]) + 1}` : 'AZ not stated'; };
    // Public means a default route to an internet gateway; without route tables in the template, the subnet's own setting.
    const open = new Set(), routed = new Set();
    const toInternet = new Set(mine.filter(([, r]) => r.type === 'AWS::EC2::Route' && [...refs(t, r.p.GatewayId)].some((g) => all.get(g).type === 'AWS::EC2::InternetGateway'))
      .flatMap(([, r]) => [...refs(t, r.p.RouteTableId)]));
    for (const [, { p }] of mine.filter(([, r]) => r.type === 'AWS::EC2::SubnetRouteTableAssociation'))
      for (const s of refs(t, p.SubnetId)) for (const table of refs(t, p.RouteTableId)) {
        routed.add(s);
        if (toInternet.has(table)) open.add(s);
      }
    for (const [z, list] of group(subnets, ([, r]) => `${vpcs.length > 1 ? `${[...refs(t, r.p.VpcId)].map(label).join() || 'VPC not stated'}, ` : ''}${zone(r)}`))
      console.log(`  ${z}: ${list.map(([k, r]) => `${label(k)} (${(routed.has(k) ? open.has(k) : r.p.MapPublicIpOnLaunch === true) ? 'public' : 'private'})`).join(', ')}`);
    for (const [name, list] of group(parts, ([, r]) => NETWORK[r.type])) console.log(`  ${name}: ${list.map(([k]) => label(k)).join(', ')}`);

    for (const [k] of parts) if (members.has(k)) console.log(`  ${label(k)} is on ${members.get(k).map(label).join(', ')}`);
    const subnetsOf = ({ p }) => {
      const groups = [...refs(t, [p.DBSubnetGroupName, p.CacheSubnetGroupName])].map((g) => [all.get(g).p.SubnetIds]);
      return [...refs(t, [groups, p.VpcConfig, p.VPCZoneIdentifier, p.Subnets, p.SubnetId, p.NetworkConfiguration, p.VPCOptions, p.BrokerNodeGroupInfo, p.ResourcesVpcConfig])].filter((s) => all.get(s).type === 'AWS::EC2::Subnet');
    };
    const placed = nodes.map(([k, r]) => [k, subnetsOf(r)]).filter(([, s]) => s.length);
    for (const [k, s] of placed) console.log(`  ${label(k)} runs in ${s.map(label).join(', ')}`);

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
  for (const [e, why] of edges) { const [a, b] = e.split('\0\0'); console.log(`  ${label(a)} -> ${label(b)} (${[...why].join(', ')})`); }
  if (unread.length) console.log('unread (one names the other and no rule here says how; look at the code)');
  for (const [a, b, type] of unread) console.log(`  ${label(a)} and ${label(b)}, in ${clean(type).replace('AWS::', '')}`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const inputs = process.argv.slice(2);
  if (!inputs.length) die('usage: inventory.mjs <template.json | template.yaml | cdk.out>...');
  print(inputs);
}
