// The template inventory, run on small templates in the shapes CDK writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { parseYaml } = await import('../skills/aws-architecture-diagram/scripts/yaml.mjs');
const script = new URL('../skills/aws-architecture-diagram/scripts/inventory.mjs', import.meta.url).pathname;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aws-inventory-'));
const run = (...args) => spawnSync('node', [script, ...args], { encoding: 'utf8' });
const get = (id, attr = 'Arn') => ({ 'Fn::GetAtt': [id, attr] });
const write = (file, Resources, Outputs) => {
  fs.mkdirSync(path.dirname(path.join(tmp, file)), { recursive: true });
  fs.writeFileSync(path.join(tmp, file), JSON.stringify({ Resources, Outputs }));
};

write('out/Data.template.json', { Orders1A2B3C4D: { Type: 'AWS::DynamoDB::Table' } }, { X: { Value: get('Orders1A2B3C4D'), Export: { Name: 'Data:OrdersArn' } } });
write('out/assembly-prod/App.template.json', {
  Queue: { Type: 'AWS::SQS::Queue' },
  Worker: { Type: 'AWS::Lambda::Function', Properties: { Role: get('Role'), Environment: { Variables: { SECRET_NAME: 'hunter2' } } } },
  Role: { Type: 'AWS::IAM::Role' },
  Policy: { Type: 'AWS::IAM::Policy', Properties: { Roles: [{ Ref: 'Role' }], PolicyDocument: { Statement: [
    { Effect: 'Allow', Action: ['dynamodb:PutItem', 'dynamodb:DescribeTable'], Resource: { 'Fn::ImportValue': 'Data:OrdersArn' } },
    { Effect: 'Allow', Action: 'sqs:ReceiveMessage', Resource: get('Queue') },
  ] } } },
  Mapping: { Type: 'AWS::Lambda::EventSourceMapping', Properties: { EventSourceArn: get('Queue'), FunctionName: { Ref: 'Worker' } } },
  Site: { Type: 'AWS::S3::Bucket' },
  Url: { Type: 'AWS::Lambda::Url', Properties: { TargetFunctionArn: get('Worker') } },
  Cdn: { Type: 'AWS::CloudFront::Distribution', Properties: { DistributionConfig: { Origins: [{ DomainName: get('Site', 'RegionalDomainName') }, { DomainName: { 'Fn::Select': [2, { 'Fn::Split': ['/', get('Url', 'FunctionUrl')] }] } }] } } },
  LogRetentionaae0aa3c5b4d4f87b02d85b201efdd8a: { Type: 'AWS::Lambda::Function' },
  Odd: { Type: 'AWS::Braket::Thing' },
});
write('net.json', {
  Vpc: { Type: 'AWS::EC2::VPC' }, Igw: { Type: 'AWS::EC2::InternetGateway' },
  Pub: { Type: 'AWS::EC2::Subnet', Properties: { AvailabilityZone: { 'Fn::Select': [0, { 'Fn::GetAZs': '' }] } } },
  Priv: { Type: 'AWS::EC2::Subnet', Properties: { AvailabilityZone: 'us-west-2b', MapPublicIpOnLaunch: true } },
  T1: { Type: 'AWS::EC2::RouteTable' }, T2: { Type: 'AWS::EC2::RouteTable' },
  A1: { Type: 'AWS::EC2::SubnetRouteTableAssociation', Properties: { SubnetId: { Ref: 'Pub' }, RouteTableId: { Ref: 'T1' } } },
  A2: { Type: 'AWS::EC2::SubnetRouteTableAssociation', Properties: { SubnetId: { Ref: 'Priv' }, RouteTableId: { Ref: 'T2' } } },
  R1: { Type: 'AWS::EC2::Route', Properties: { RouteTableId: { Ref: 'T1' }, GatewayId: { Ref: 'Igw' } } },
  Alb: { Type: 'AWS::ElasticLoadBalancingV2::LoadBalancer', Properties: { Subnets: [{ Ref: 'Pub' }] } },
  Tg: { Type: 'AWS::ElasticLoadBalancingV2::TargetGroup' },
  L: { Type: 'AWS::ElasticLoadBalancingV2::Listener', Properties: { LoadBalancerArn: { Ref: 'Alb' }, DefaultActions: [{ TargetGroupArn: { Ref: 'Tg' } }] } },
  Svc: { Type: 'AWS::ECS::Service', Properties: { LoadBalancers: [{ TargetGroupArn: { Ref: 'Tg' } }], NetworkConfiguration: { AwsvpcConfiguration: { Subnets: [{ Ref: 'Priv' }] } } } },
});

test('a cdk.out folder is read as one system: nested assemblies, cross-stack imports, trimmed names', () => {
  const r = run(path.join(tmp, 'out'));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Amazon DynamoDB: Orders\n/);
  assert.match(r.stdout, /Worker -> Orders \(writes\)/);
  assert.match(r.stdout, /Queue -> Worker \(triggers\)/);
  assert.match(r.stdout, /Cdn -> Site \(origin\)/);
  assert.match(r.stdout, /Cdn -> Worker \(origin\)/);
  assert.ok(!/Worker -> Queue/.test(r.stdout), 'the read grant of a trigger is not a second arrow');
});

test('plumbing is counted, an unknown type is named, and no property value is printed', () => {
  const { stdout } = run(path.join(tmp, 'out'));
  assert.match(stdout, /AWS Lambda: Worker\n/);
  assert.match(stdout, /left out: .*IAM::Policy 1.*Lambda::Function 1/);
  assert.match(stdout, /not classified, decide yourself: Braket::Thing 1/);
  assert.ok(!stdout.includes('hunter2'));
});

test('the network section goes by routes, not by a subnet flag, and places what runs in a subnet', () => {
  const { stdout } = run(path.join(tmp, 'net.json'));
  assert.match(stdout, /AZ 1: Pub \(public\)/);
  assert.match(stdout, /us-west-2b: Priv \(private(, no way out)?\)/);
  assert.match(stdout, /Svc runs in Priv/);
  assert.match(stdout, /Alb -> Svc \(load balancer\)/);
});

test('SAM, AppSync, Cognito and Firehose declare connections too', () => {
  write('more.json', {
    Fn: { Type: 'AWS::Serverless::Function', Properties: { Events: { Q: { Type: 'SQS', Properties: { Queue: get('Jobs') } } }, Policies: [{ DynamoDBCrudPolicy: { TableName: { Ref: 'Table' } } }] } },
    Jobs: { Type: 'AWS::SQS::Queue' }, Table: { Type: 'AWS::Serverless::SimpleTable' },
    Api: { Type: 'AWS::AppSync::GraphQLApi' }, Source: { Type: 'AWS::AppSync::DataSource', Properties: { ApiId: get('Api', 'ApiId'), LambdaConfig: { LambdaFunctionArn: get('Fn') } } },
    Pool: { Type: 'AWS::Cognito::UserPool', Properties: { LambdaConfig: { PostConfirmation: get('Fn') } } },
    Stream: { Type: 'AWS::Kinesis::Stream' }, Lake: { Type: 'AWS::S3::Bucket' },
    Hose: { Type: 'AWS::KinesisFirehose::DeliveryStream', Properties: { KinesisStreamSourceConfiguration: { KinesisStreamARN: get('Stream') }, ExtendedS3DestinationConfiguration: { BucketARN: get('Lake') } } },
  });
  const { stdout } = run(path.join(tmp, 'more.json'));
  for (const line of ['Jobs -> Fn (triggers)', 'Fn -> Table (allowed by DynamoDBCrudPolicy)', 'Api -> Fn (data source)', 'Pool -> Fn (triggers)', 'Stream -> Hose (source)', 'Hose -> Lake (delivers to)'])
    assert.ok(stdout.includes(line), `${line}\n${stdout}`);
});

test('subnets are listed under their own VPC when a template has two', () => {
  const subnet = (vpc) => ({ Type: 'AWS::EC2::Subnet', Properties: { VpcId: { Ref: vpc }, AvailabilityZone: 'us-west-2a' } });
  write('two.json', { Hub: { Type: 'AWS::EC2::VPC' }, Spoke: { Type: 'AWS::EC2::VPC' }, A: subnet('Hub'), B: subnet('Spoke') });
  assert.match(run(path.join(tmp, 'two.json')).stdout, /Hub, us-west-2a: A \(private\)\n {2}Spoke, us-west-2a: B/);
});

test("a stranger's template cannot forge a line, print an account number or crash the reader", () => {
  write('hostile.json', { X: { Type: 'constructor' }, Y: { Type: 'AWS::SQS::Queue', Metadata: { 'aws:cdk:path': 'S/a\n\u001b[31mforged 123456789012/Resource' } } });
  const r = run(path.join(tmp, 'hostile.json'));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Amazon SQS: a \[31mforged \(account\)\n/);
  assert.match(r.stdout, /not classified, decide yourself: constructor 1/);
});

test('a YAML template reads like its JSON form, short tags included', () => {
  fs.writeFileSync(path.join(tmp, 't.yaml'), `Resources:
  Queue: { Type: AWS::SQS::Queue } # a comment
  Fn:
    Type: AWS::Lambda::Function
    Properties:
      Role: !GetAtt Role.Arn
      Code:
        ZipFile: |
          // Resources: not a key
          exports.handler = () => {};
  Role:
    Type: 'AWS::IAM::Role'
    Properties:
      Policies:
      - PolicyName: "send"
        PolicyDocument:
          Statement:
          - Effect: Allow
            Action: [sqs:SendMessage]
            Resource: !Sub '\${Queue.Arn}'
`);
  const r = run(path.join(tmp, 't.yaml'));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Fn -> Queue \(sends\)/);
});

test('YAML beyond the subset is refused by line, never misread', () => {
  for (const [text, line] of [['Resources:\n  A: &x\n    Type: B\n  C: *x\n', 2], ['Resources:\n\tA: 1\n', 2], ['Resources:\n  A: 1\n  A: 2\n', 3]])
    assert.throws(() => parseYaml(text), new RegExp(`line ${line}`), text);
  assert.deepEqual(parseYaml("a: 'it''s'\nb: >-\n  one\n  two\n\n  three\nc: [1, 'x', {d: !Ref E}]\nf: 2010-09-09\ng: 'no'\n"),
    { a: "it's", b: 'one two\nthree', c: [1, 'x', { d: { Ref: 'E' } }], f: '2010-09-09', g: 'no' });
});

test('security groups: who is in one, and which rule lets one connect to another', () => {
  write('sg.json', {
    AppSg: { Type: 'AWS::EC2::SecurityGroup' },
    DbSg: { Type: 'AWS::EC2::SecurityGroup', Properties: { SecurityGroupIngress: [{ FromPort: 5432, ToPort: 5432, IpProtocol: 'tcp', SourceSecurityGroupId: get('AppSg', 'GroupId') }] } },
    App: { Type: 'AWS::Lambda::Function', Properties: { VpcConfig: { SecurityGroupIds: [get('AppSg', 'GroupId')] } } },
    Db: { Type: 'AWS::RDS::DBInstance', Properties: { VPCSecurityGroups: [get('DbSg', 'GroupId')] } },
  });
  const { stdout } = run(path.join(tmp, 'sg.json'));
  assert.match(stdout, /AppSg is on App/);
  assert.match(stdout, /App -> Db \(may connect on 5432\)/);
});

test('a link no rule names is reported, not dropped', () => {
  write('odd.json', { Topic: { Type: 'AWS::SNS::Topic' }, Job: { Type: 'AWS::Glue::Job', Properties: { NotificationProperty: { Topic: { Ref: 'Topic' } } } } });
  const { stdout } = run(path.join(tmp, 'odd.json'));
  assert.match(stdout, /unread[^\n]*\n\s+Job[^\n]*Topic/);
});

test('input that is not a template fails and says what to do', () => {
  fs.writeFileSync(path.join(tmp, 'bad.yaml'), 'Resources:\n  A: *nope\n');
  assert.match(run(path.join(tmp, 'bad.yaml')).stderr, /cannot read it as a template \(.*line 2.*Read this file yourself/);
  assert.match(run(path.join(tmp, 'missing')).stderr, /no such file/);
  assert.equal(run().status, 1);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('SAM: the shared settings, the API an event does not name, a schedule and a state machine', () => {
  fs.writeFileSync(path.join(tmp, 'sam.yaml'), `Transform: AWS::Serverless-2016-10-31
Globals:
  Function: { Runtime: nodejs24.x, Environment: { Variables: { TABLE: !Ref Orders } } }
Resources:
  Orders: { Type: AWS::DynamoDB::Table }
  Create:
    Type: AWS::Serverless::Function
    Properties:
      Events:
        Post: { Type: Api, Properties: { Path: /orders, Method: post } }
        Nightly: { Type: Schedule, Properties: { Schedule: rate(1 day) } }
  Flow:
    Type: AWS::Serverless::StateMachine
    Properties: { DefinitionSubstitutions: { Fn: !GetAtt Create.Arn } }
`);
  const { stdout } = run(path.join(tmp, 'sam.yaml'));
  for (const re of [/ServerlessRestApi -> Create \(triggers\)/, /CreateNightly -> Create \(rule target\)/, /Flow -> Create \(runs\)/, /Create -> Orders \(environment\)/, /AWS Step Functions: Flow/, /Create: nodejs24\.x/]) assert.match(stdout, re);
  assert.doesNotMatch(stdout, /not classified/);
});

test('a link through a nested stack, a stack output or an SSM parameter is followed, or said when its other end is not here', () => {
  const w = (n, d) => fs.writeFileSync(path.join(tmp, 'links', n), JSON.stringify(d)); fs.mkdirSync(path.join(tmp, 'links'));
  const fn = (v) => ({ Type: 'AWS::Lambda::Function', Properties: { Environment: { Variables: { V: v } } } });
  w('Top.template.json', { Resources: { Orders: { Type: 'AWS::DynamoDB::Table' }, Where: { Type: 'AWS::SSM::Parameter', Properties: { Name: '/app/table', Value: { Ref: 'Orders' } } },
    Part: { Type: 'AWS::CloudFormation::Stack', Properties: { Parameters: { referencetoTopOrdersRef: { Ref: 'Orders' } } }, Metadata: { 'aws:asset:path': 'Part.nested.template.json' } }, Front: fn({ 'Fn::GetAtt': ['Part', 'Outputs.Inner'] }) }, Outputs: { Table: { Value: { Ref: 'Orders' } } } });
  w('Part.nested.template.json', { Parameters: { referencetoTopOrdersRef: { Type: 'String' } }, Resources: { InnerFn: fn({ Ref: 'referencetoTopOrdersRef' }) }, Outputs: { Inner: { Value: { Ref: 'InnerFn' } } } });
  w('Other.template.json', { Resources: { ByOutput: fn({ 'Fn::GetStackOutput': { StackName: 'Top', OutputName: 'Table' } }), BySsm: fn('{{resolve:ssm:/app/table}}'), Lost: fn('{{resolve:ssm:/else/where}}'), Gone: fn({ 'Fn::GetStackOutput': { StackName: 'Far', OutputName: 'Bus' } }), Nothing: null } });
  const { stdout, stderr } = run(path.join(tmp, 'links'));
  assert.equal(stderr, '');
  for (const re of [/InnerFn -> Orders/, /Front -> InnerFn/, /ByOutput -> Orders/, /BySsm -> Orders/, /Lost -> what SSM parameter \/else\/where names/, /Gone -> Bus of stack Far/]) assert.match(stdout, re);
});

const one = (name, doc) => { const f = path.join(tmp, name); fs.writeFileSync(f, JSON.stringify(doc)); return run(f); };

test('a template that two nested stacks use is fed by both', () => {
  const w = (n, d) => fs.writeFileSync(path.join(tmp, 'twice', n), JSON.stringify(d)); fs.mkdirSync(path.join(tmp, 'twice'));
  const stack = (t) => ({ Type: 'AWS::CloudFormation::Stack', Properties: { TemplateURL: 'child.template.json', Parameters: { Tbl: { Ref: t } } } });
  w('root.template.json', { Resources: { TableA: { Type: 'AWS::DynamoDB::Table' }, TableB: { Type: 'AWS::DynamoDB::Table' }, A: stack('TableA'), B: stack('TableB') } });
  w('child.template.json', { Parameters: { Tbl: { Type: 'String' } }, Resources: { Fn: { Type: 'AWS::Lambda::Function', Properties: { Environment: { Variables: { T: { Ref: 'Tbl' } } } } } } });
  const { stdout } = run(path.join(tmp, 'twice'));
  assert.match(stdout, /Fn -> TableA/); assert.match(stdout, /Fn -> TableB/);
});

test('a setting given by reference prints as the name it refers to', () => {
  const { stdout } = one('byref.json', { Resources: {
    Task: { Type: 'AWS::ECS::TaskDefinition', Properties: { ContainerDefinitions: [{ Name: { Ref: 'ServiceName' }, PortMappings: [{ ContainerPort: 80 }] }] } },
    Asg: { Type: 'AWS::AutoScaling::AutoScalingGroup', Properties: { MinSize: 1, MaxSize: { Ref: 'MaxHosts' } } },
    T: { Type: 'AWS::DynamoDB::Table', Properties: { KeySchema: [{ AttributeName: { 'Fn::Sub': '${Key}Id' } }] } } } });
  assert.doesNotMatch(stdout, /\[object/);
  for (const re of [/container ServiceName :80/, /1 to MaxHosts instances/, /key \$\{Key\}Id/]) assert.match(stdout, re);
});

test('names that lead back to themselves, and empty or odd entries, stop nothing', () => {
  const env = (v) => ({ Type: 'AWS::Lambda::Function', Properties: { Environment: { Variables: { V: v } } } });
  const loop = one('loop.json', { Resources: { P: { Type: 'AWS::SSM::Parameter', Properties: { Name: '/a', Value: '{{resolve:ssm:/a}}' } }, Fn: env('{{resolve:ssm:/a}}') } });
  assert.equal(loop.status, 0, loop.stderr);
  const odd = one('odd.json', { Transform: 'AWS::Serverless-2016-10-31', Globals: null, Outputs: { O: null }, Resources: { L: { Type: ['AWS::S3::Bucket'] }, Pipe: { Type: 'AWS::CodePipeline::Pipeline', Properties: { Stages: [null] } },
    F: { Type: 'AWS::Serverless::Function', Properties: { Events: { E: null } } }, G: { Type: 'AWS::EC2::SecurityGroup', Properties: { SecurityGroupIngress: [null] } } } });
  assert.equal(odd.status, 0, odd.stderr); assert.match(odd.stdout, /AWS Lambda: F/);
});
