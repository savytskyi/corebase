// The JSON:API shape that the web and mobile apps read.
const {CREDENTIAL_FIELDS} = require('../utils/visibility');

const INTERNAL_FIELDS = {
    booking: ['cancellation_attempt', 'cancellation_started_at'],
    business: ['stripe_status_revision'],
};

function objectToEmber(obj, emberModelName) {
    if (obj === null || obj === undefined) {
        throw new Error('Incorrect object type');
    }
    const attributes = {...obj};
    for (const field of CREDENTIAL_FIELDS) delete attributes[field];
    for (const field of INTERNAL_FIELDS[emberModelName] ?? []) delete attributes[field];
    return {type: emberModelName, id: obj.id, attributes};
}

const arrayToEmber = (array, emberModelName) => array.map((obj) => objectToEmber(obj, emberModelName));

function setRelation(emberObject, name, data) {
    emberObject.relationships = emberObject.relationships || {};
    emberObject.relationships[name] = {data};
    return emberObject;
}

// Relates `data` (an object or a list) to the object and sideloads it with the result.
function sideload(resultObject, emberObject, name, data) {
    setRelation(emberObject, name, data);
    resultObject.included = resultObject.included.concat(data);
}

function moveRelationsToIncluded(resultObject, emberObject) {
    for (const {data} of Object.values(emberObject.relationships ?? {})) {
        resultObject.included = resultObject.included.concat(data);
    }
    return resultObject;
}

function filterUniqueObjects(array) {
    const seen = new Set();
    return array.filter(({type, id}) => {
        const key = `${type}|${id}`;
        return !seen.has(key) && seen.add(key);
    });
}

module.exports = {
    objectToEmber,
    arrayToEmber,
    setRelation,
    sideload,
    moveRelationsToIncluded,
    filterUniqueObjects,
};
