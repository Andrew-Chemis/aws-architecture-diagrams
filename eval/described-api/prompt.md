Draw the architecture of our photo service. People open the site through Amazon CloudFront, which serves the pages from an
S3 bucket and sends /api/* to API Gateway. API Gateway checks sign-ins with Cognito and calls one Lambda function, which
keeps the photo list in DynamoDB. The function also hands out upload links, so browsers put photos straight into a second S3
bucket. Each new photo there starts another Lambda function that makes a thumbnail and writes it back to that bucket.
