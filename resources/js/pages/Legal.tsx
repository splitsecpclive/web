import { Card, CardBody } from 'reactstrap';

import Layout from '../components/Layout';
import legal from '../../content/legal.md';

export default function Legal() {
    return (
        <Layout title="Terms & Privacy" wide heading={false}>
            <Card className="legal">
                <CardBody>
                    <h1 className="h2 text-center mb-4">Terms &amp; Privacy</h1>
                    <div dangerouslySetInnerHTML={{ __html: legal }} />
                </CardBody>
            </Card>
        </Layout>
    );
}
